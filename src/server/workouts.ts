import { adaptiveSetTarget } from "@/lib/progression";
import { prepareTrainingInsights, unresolvedExerciseRestrictions } from "./training-insights";
import { memberPreferences } from "./member-preferences";
import type { OfflineExercise } from "@/lib/offline-types";
import { trainingPrescription, readTrainingSettings } from "@/lib/training-config";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import type { LoadEntryModeValue, LoadTrackingTypeValue } from "@/lib/load-tracking";

export type PreviousSet = { setNumber: number; weightKg: number | null };
export type PreviousTypedSet = { setNumber: number; loadValue: number | null };

export function prefillWeights(setCount: number, previousSets: PreviousSet[]): Array<number | null> {
  const latestWeight = [...previousSets].reverse().find((set) => set.weightKg !== null)?.weightKg ?? null;
  return Array.from({ length: setCount }, (_, index) => previousSets.find((set) => set.setNumber === index + 1)?.weightKg ?? latestWeight);
}

export function prefillLoads(setCount: number, previousSets: PreviousTypedSet[]): Array<number | null> {
  const latestLoad = [...previousSets].reverse().find((set) => set.loadValue !== null)?.loadValue ?? null;
  return Array.from({ length: setCount }, (_, index) => previousSets.find((set) => set.setNumber === index + 1)?.loadValue ?? latestLoad);
}

export async function startWorkout(prisma: PrismaClient, userId: string, workoutDayId: string, cardioPlanned = false) {
  const existing = await prisma.workoutSession.findFirst({ where: { userId, status: "IN_PROGRESS" }, select: { id: true, exerciseSessions: { orderBy: { position: "asc" }, take: 1, select: { id: true } } } });
  if (existing) return { ...existing, resumed: true };

  try {
    return await prisma.$transaction(async (tx) => {
      const day = await tx.workoutDay.findFirst({
        where: { id: workoutDayId, programVersion: { program: { userId } } },
        include: {
          programVersion: { include: { program: true } },
          workoutExercises: { orderBy: { position: "asc" }, include: { exercise: true, exerciseRevision: true } },
        },
      });
      const settings = await tx.appSettings.findUnique({ where: { userId }, select: { activeProgramId: true } });
      if (!day || settings?.activeProgramId !== day.programVersion.programId || day.programVersion.program.activeVersionId !== day.programVersionId || day.programVersion.program.status !== "ACTIVE") throw new Error("WORKOUT_DAY_NOT_ACTIVE");

      const preferences = await tx.appSettings.findUnique({where:{userId},select:{trainingSettings:true}});
      const config = readTrainingSettings(preferences?.trainingSettings);
      const targets = day.workoutExercises.map(item=>({
        exerciseId:item.exerciseId,exerciseRevisionId:item.exerciseRevisionId,measurementType:item.measurementType,
        loadTrackingType:item.loadTrackingTypeSnapshot,loadEntryMode:item.loadEntryModeSnapshot,
        position:item.position,restSeconds:item.restSeconds,plannedSets:item.sets,
      } as OfflineExercise));
      const [profile, preferencesForMember] = await Promise.all([
        tx.onboardingProfile.findUnique({where:{userId}}),memberPreferences(tx,userId),
      ]);
      await prepareTrainingInsights(tx,userId,targets,config,{
        excluded:[...(profile?.excludedExerciseIds ?? []),...preferencesForMember.excluded],
        equipment:profile?.equipmentRestricted ? profile.availableEquipmentIds : undefined,
        freeText:unresolvedExerciseRestrictions(profile),
      });
      return tx.workoutSession.create({
        data: {
          userId,
          programVersionId: day.programVersionId,
          workoutDayId: day.id,
          workoutDayNameSnapshot: day.name,
          cardioPlanned,
          exerciseSessions: {
            create: day.workoutExercises.map((planned, exerciseIndex) => {
              const evidence = targets[exerciseIndex];
              const isLegacy = planned.loadTrackingTypeSnapshot === null || planned.loadEntryModeSnapshot === null;
              const trackingType = planned.loadTrackingTypeSnapshot as LoadTrackingTypeValue | null;
              const entryMode = planned.loadEntryModeSnapshot as LoadEntryModeValue | null;
              const approved = trainingPrescription.safeParse(planned.trainingPrescription).data;
              const equipment = config.exercises.find(c=>c.exerciseId===planned.exerciseId && c.revisionId===planned.exerciseRevisionId);
              const authorised = approved?.sets.every(s=>s.load===null || equipment?.loads.includes(s.load)) ? approved.sets : [];
              return {
              exerciseId: planned.exerciseId,
              position: planned.position,
              exerciseRevisionId: planned.exerciseRevisionId,
              exerciseNameSnapshot: (planned.exerciseRevision?.snapshot as { name?: string } | undefined)?.name ?? planned.exercise.name,
              plannedSets: planned.sets,
              targetRpe: planned.targetRpe, progressionTarget: planned.progressionTarget, coachingNotes: planned.coachingNotes,
              measurementType: planned.measurementType, targetDurationSeconds: planned.targetDurationSeconds,
              targetReps: planned.targetReps,
              restSeconds: planned.restSeconds,
              autoRest: planned.autoRest,
              loadTrackingTypeSnapshot: trackingType,
              loadEntryModeSnapshot: entryMode,
              loadMultiplierSnapshot: isLegacy ? null : (planned.exerciseRevision?.snapshot as { loadMultiplier?: number } | undefined)?.loadMultiplier ?? planned.exercise.loadMultiplier,
              setLogs: {
                create: Array.from({ length: planned.sets }, (_, index) => {
                  const number = index + 1;
                  const accepted = authorised.find((set) => set.number === number);
                  const plannedLoad = isLegacy ? planned.plannedWeightKg : planned.plannedLoadValue;
                  const timed = planned.measurementType === "DURATION";
                  const working = adaptiveSetTarget(evidence.progression, number, {
                    plannedLoad: accepted?.load ?? (plannedLoad == null ? null : Number(plannedLoad)),
                    target: accepted?.work ?? (timed ? planned.targetDurationSeconds ?? 30 : planned.targetReps),
                    allowedLoads: equipment?.loads,
                  });
                  return {
                    setNumber: number,
                    measurementType: planned.measurementType,
                    targetDurationSeconds: timed ? working.target : null,
                    targetReps: timed ? planned.targetReps : working.target,
                    actualReps: timed ? null : working.target,
                    weightKg: isLegacy ? working.load : null,
                    loadValue: isLegacy ? null : working.load,
                    loadTrackingType: trackingType,
                  };
                }),
              },
            };
            }),
          },
        },
        select: { id: true, exerciseSessions: { orderBy: { position: "asc" }, take: 1, select: { id: true } } },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  } catch (error) {
    if (typeof error === "object" && error && "code" in error && error.code === "P2002") {
      const winner = await prisma.workoutSession.findFirst({ where: { userId, status: "IN_PROGRESS" }, select: { id: true, exerciseSessions: { orderBy: { position: "asc" }, take: 1, select: { id: true } } } });
      if (winner) return { ...winner, resumed: true };
    }
    throw error;
  }
}
