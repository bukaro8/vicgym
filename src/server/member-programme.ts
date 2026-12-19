import type { OfflineExercise } from "@/lib/offline-types";
import { z } from "zod";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { AuthenticatedUser } from "@/lib/authorization";
import { movementClassification } from "@/lib/catalogue-duplicates";
import { permitsCoachingExercise } from "@/lib/coaching-profile";
import { builderSlotSchema } from "@/lib/programme-builder";
import { getActiveProgramme } from "./active-programme";
import { memberPreferences } from "./member-preferences";
import { preparePreviousPerformance } from "./performance-history";
import { builderCatalogue } from "./programme-builder";

export class MemberConflict extends Error {}
const slot = z.object({
  versionId: z.uuid(),
  daySlug: z.string().min(1),
  exerciseId: z.uuid(),
  workoutId: z.uuid().optional(),
});
const replacement = builderSlotSchema
  .pick({
    exerciseId: true,
    sets: true,
    restSeconds: true,
    loadValue: true,
  })
  .extend({
    revisionId: z.uuid(),
    target: z.number().int().positive().max(86400),
  })
  .strict();
export const memberAction = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("allow"),
      exerciseId: z.uuid(),
      changedAt: z.string(),
    })
    .strict(),
  slot.extend({ action: z.literal("options") }).strict(),
  slot
    .extend({
      action: z.literal("apply"),
      allDays: z.boolean(),
      currentExerciseSessionId: z.uuid().optional(),
      exclude: z.boolean(),
      reason: z.string().trim().max(300),
      replacement: replacement.nullable(),
      confirmation: z.literal("CHANGE_FUTURE_WORKOUTS"),
    })
    .strict(),
]);

type ProgrammeSlot = NonNullable<
  NonNullable<Awaited<ReturnType<typeof getActiveProgramme>>>["activeVersion"]
>["days"][number]["workoutExercises"][number];
function copySlot(
  item: ProgrammeSlot,
): Prisma.WorkoutExerciseUncheckedCreateWithoutWorkoutDayInput {
  return {
    position: item.position,
    trainingPrescription: item.trainingPrescription ?? Prisma.DbNull,
    exerciseId: item.exerciseId,
    exerciseRevisionId: item.exerciseRevisionId,
    sets: item.sets,
    targetReps: item.targetReps,
    measurementType: item.measurementType,
    targetDurationSeconds: item.targetDurationSeconds,
    plannedWeightKg: item.plannedWeightKg,
    plannedLoadValue: item.plannedLoadValue,
    preferPlannedLoad: item.preferPlannedLoad,
    loadTrackingTypeSnapshot: item.loadTrackingTypeSnapshot,
    loadEntryModeSnapshot: item.loadEntryModeSnapshot,
    restSeconds: item.restSeconds,
    autoRest: item.autoRest,
    targetRpe: item.targetRpe,
    coachingNotes: item.coachingNotes,
    progressionTarget: item.progressionTarget,
  };
}

export async function changeMemberProgramme(
  db: PrismaClient,
  actor: AuthenticatedUser,
  input: z.infer<typeof memberAction>,
) {
  if (actor.role !== "USER")
    throw new MemberConflict("Member account required.");
  const userId = actor.id;
  return db.$transaction(
    async (tx) => {
      const { preferences, excluded } = await memberPreferences(tx, userId);
      if (input.action === "allow") {
        const item = preferences.find(
          (p) =>
            p.exerciseId === input.exerciseId &&
            p.changedAt === input.changedAt,
        );
        if (!item?.excluded)
          throw new MemberConflict("Preferences changed. Refresh this page.");
        item.excluded = false;
        await tx.appSettings.update({
          where: { userId },
          data: { exercisePreferences: preferences },
        });
        return { allowed: true };
      }

      const program = await getActiveProgramme(tx, userId);
      const version = program?.activeVersion;
      if (
        !program ||
        program.userId !== userId ||
        !version ||
        version.programId !== program.id ||
        (version.id !== input.versionId && (input.action === "apply" || !input.workoutId))
      )
        throw new MemberConflict(
          "Your active plan changed. Open Programme to edit the latest version.",
        );
      const workout = input.workoutId ? await tx.workoutSession.findFirst({
        where:{id:input.workoutId,userId,status:"IN_PROGRESS",programVersion:{programId:program.id},workoutDay:{slug:input.daySlug}},
        select:{id:true},
      }) : null;
      if (input.workoutId && !workout) throw new MemberConflict("This workout no longer belongs to the active programme.");
      const days = version.days.filter((day) =>
        day.workoutExercises.some((e) => e.exerciseId === input.exerciseId),
      );
      const selected = days.find((day) => day.slug === input.daySlug);
      const original = selected?.workoutExercises.find(
        (e) => e.exerciseId === input.exerciseId,
      );
      if (!selected || !original)
        throw new MemberConflict("This exercise is no longer on that day.");

      const profile = await tx.onboardingProfile.findUnique({
        where: { userId },
      });
      const { rows, catalogue } = await builderCatalogue(tx);
      const sources = new Map(rows.map((r) => [r.id, r]));
      const pattern = movementClassification(original.exercise).pattern;
      const primary =
        catalogue
          .find((e) => e.id === input.exerciseId)
          ?.muscles.filter((m) => m.role === "PRIMARY") ?? [];
      const alternatives = catalogue.flatMap((e) => {
        const row = sources.get(e.id)!;
        const required = row.requiredEquipment.map((r) => r.equipmentId);
        if (row.equipmentId) required.push(row.equipmentId);
        if (
          !e.active ||
          !e.available ||
          !e.revisionId ||
          excluded.includes(e.id) ||
          !permitsCoachingExercise(profile, e.id, required) ||
          selected.workoutExercises.some((slot) => slot.exerciseId === e.id)
        )
          return [];
        const movement = movementClassification(row).pattern;
        const muscles = e.muscles.filter((m) => m.role === "PRIMARY");
        const similar = !!movement && movement === pattern;
        const shared = muscles.some((m) =>
          primary.some((old) => old.slug === m.slug),
        );
        const caution =
          profile?.hasLimitations &&
          e.muscles.some((m) => {
            const group = m.groupName.toLowerCase();
            const areas = profile.limitationAreas;
            return (
              (areas.includes("BACK") && group === "back") ||
              (areas.includes("CORE") && group === "core") ||
              (areas.includes("LOWER_BODY") &&
                ["legs", "hips", "lower body"].includes(group)) ||
              (areas.includes("UPPER_BODY") &&
                ["arms", "shoulders", "back", "upper body", "chest"].includes(
                  group,
                ))
            );
          });
        return [
          {
            ...e,
            equipment: [
              ...new Set([
                ...e.equipment,
                ...(row.equipment ? [row.equipment.name] : []),
              ]),
            ],
            movement,
            similar,
            caution: !!caution,
            score: (similar ? 4 : 0) + (shared ? 2 : 0) - (caution ? 8 : 0),
            duplicate: days.some((day) =>
              day.workoutExercises.some((slot) => slot.exerciseId === e.id),
            ),
            exerciseId: e.id,
            previousPerformance: [] as string[],
          },
        ];
      });
      if (input.action === "options") {
        await preparePreviousPerformance(tx, userId, alternatives);
        return {
          activeVersionId: version.id,
          days: days.map((d) => ({
            slug: d.slug,
            name: d.name,
            onlyExercise: d.workoutExercises.length === 1,
          })),
          limitations: [profile?.limitationsText, profile?.exerciseRestrictions]
            .filter(Boolean)
            .join(" · "),
          alternatives: alternatives.sort((a, b) => b.score - a.score),
        };
      }

      const affected = input.allDays ? days : [selected];
      const change = input.replacement;
      const exercise = alternatives.find((e) => e.id === change?.exerciseId);
      if (!change && affected.some((d) => d.workoutExercises.length === 1))
        throw new MemberConflict(
          "Each day needs an exercise. Choose a replacement instead.",
        );
      if (change) {
        if (
          !exercise ||
          exercise.revisionId !== change.revisionId ||
          (input.allDays && exercise.duplicate)
        )
          throw new MemberConflict(
            "Replacement unavailable or already on a selected day. Choose again.",
          );
        if (exercise.measurementType === "REPETITIONS" && change.target > 999)
          throw new MemberConflict("Enter 1–999 repetitions.");
        const load = change.loadValue;
        if (
          load !== null &&
          (exercise.loadTrackingType === "MACHINE_LEVEL"
            ? !Number.isInteger(load)
            : exercise.loadTrackingType !== "KILOGRAM" ||
              Number(load.toFixed(2)) !== load)
        )
          throw new MemberConflict("Check the resistance for this exercise.");
      }
      let currentExercise: OfflineExercise | undefined;
      if (input.currentExerciseSessionId) {
        if (!workout || !exercise || !change) throw new MemberConflict("Choose a replacement for this workout.");
        const slot = await tx.exerciseSession.findFirst({
          where:{id:input.currentExerciseSessionId,workoutSessionId:workout.id,exerciseId:original.exerciseId,
            setLogs:{none:{OR:[{completedAt:{not:null}},{restPeriod:{isNot:null}}]}}},
        });
        const duplicate = await tx.exerciseSession.findFirst({where:{workoutSessionId:workout.id,exerciseId:exercise.id},select:{id:true}});
        if (!slot || duplicate) throw new MemberConflict("The current exercise has recorded activity or the replacement is already in this workout.");
        const timed = exercise.measurementType === "DURATION";
        const reps = timed ? exercise.defaultTargetReps : change.target;
        const duration = timed ? change.target : null;
        await tx.exerciseSession.delete({where:{id:slot.id}});
        const created = await tx.exerciseSession.create({data:{
          workoutSessionId:workout.id,exerciseId:exercise.id,exerciseRevisionId:exercise.revisionId,exerciseNameSnapshot:exercise.name,
          position:slot.position,plannedSets:change.sets,targetReps:reps,targetDurationSeconds:duration,measurementType:exercise.measurementType,
          restSeconds:change.restSeconds,autoRest:slot.autoRest,loadTrackingTypeSnapshot:exercise.loadTrackingType,
          loadEntryModeSnapshot:exercise.loadEntryMode,loadMultiplierSnapshot:exercise.loadMultiplier,
          setLogs:{create:Array.from({length:change.sets},(_,i)=>({
            setNumber:i+1,targetReps:reps,targetDurationSeconds:duration,measurementType:exercise.measurementType,
            actualReps:timed?null:reps,loadValue:change.loadValue,loadTrackingType:exercise.loadTrackingType,
          }))},
        },include:{setLogs:{orderBy:{setNumber:"asc"}}}});
        await preparePreviousPerformance(tx,userId,[exercise]);
        currentExercise = {
          id:created.id,exerciseId:exercise.id,exerciseRevisionId:exercise.revisionId,slug:exercise.slug,name:exercise.name,
          position:slot.position,plannedSets:change.sets,targetReps:reps,targetDurationSeconds:duration,measurementType:exercise.measurementType,
          restSeconds:change.restSeconds,autoRest:slot.autoRest,repMode:exercise.repMode==="PER_SIDE"?"PER_SIDE":"TOTAL",
          loadTrackingType:exercise.loadTrackingType,loadEntryMode:exercise.loadEntryMode,equipmentName:exercise.equipment.join(", ")||null,
          imagePath:exercise.imagePath,videoPath:exercise.videoPath,previousPerformance:exercise.previousPerformance,
          sets:created.setLogs.map(set=>({id:set.id,setNumber:set.setNumber,targetReps:reps,actualReps:set.actualReps,measurementType:exercise.measurementType,
            targetDurationSeconds:duration,weightKg:null,loadValue:change.loadValue,loadTrackingType:exercise.loadTrackingType,completedAt:null})),
        };
      }
      const latest = await tx.programVersion.findFirstOrThrow({
        where: { programId: program.id },
        orderBy: { versionNumber: "desc" },
      });
      const next = await tx.programVersion.create({
        data: {
          programId: program.id,
          versionNumber: latest.versionNumber + 1,
          source: "MANUAL",
          nameSnapshot: version.nameSnapshot ?? program.name,
          notes: version.notes,
          weeklySchedule: version.weeklySchedule ?? Prisma.DbNull,
          days: {
            create: version.days.map((day) => ({
              slug: day.slug,
              name: day.name,
              rotationOrder: day.rotationOrder,
              workoutExercises: {
                create: day.workoutExercises
                  .filter(
                    (item) =>
                      change ||
                      !affected.includes(day) ||
                      item.exerciseId !== original.exerciseId,
                  )
                  .map((item, index) => {
                    const position = index + 1;
                    if (
                      affected.includes(day) &&
                      item.exerciseId === original.exerciseId &&
                      change &&
                      exercise
                    ) {
                      const timed = exercise.measurementType === "DURATION";
                      return {
                        position,
                        exerciseId: exercise.id,
                        exerciseRevisionId: exercise.revisionId,
                        sets: change.sets,
                        measurementType: exercise.measurementType,
                        targetDurationSeconds: timed ? change.target : null,
                        targetReps: timed
                          ? exercise.defaultTargetReps
                          : change.target,
                        restSeconds: change.restSeconds,
                        autoRest: item.autoRest,
                        plannedLoadValue: change.loadValue,
                        preferPlannedLoad: change.loadValue !== null,
                        loadTrackingTypeSnapshot: exercise.loadTrackingType,
                        loadEntryModeSnapshot: exercise.loadEntryMode,
                      };
                    }
                    return { ...copySlot(item), position };
                  }),
              },
            })),
          },
        },
      });
      await tx.workoutProgram.update({
        where: { id: program.id, userId, activeVersionId: version.id },
        data: { activeVersionId: next.id },
      });
      const preference = {
        exerciseId: original.exerciseId,
        name: original.exercise.name,
        replacement: exercise?.name ?? null,
        days: affected.map((d) => d.name),
        reason: input.reason,
        excluded: input.exclude || excluded.includes(original.exerciseId),
        changedAt: new Date().toISOString(),
      };
      await tx.appSettings.update({
        where: { userId, activeProgramId: program.id },
        data: {
          exercisePreferences: [
            ...preferences.filter((p) => p.exerciseId !== original.exerciseId),
            preference,
          ],
        },
      });
      return { versionNumber: next.versionNumber, activeVersionId:next.id, currentExercise };
    },
    { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
  );
}
export type MemberOptions = Extract<
  Awaited<ReturnType<typeof changeMemberProgramme>>,
  { alternatives: unknown }
>;
