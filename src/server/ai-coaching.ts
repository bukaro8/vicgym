import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import {
  aiProgrammeJsonSchema,
  buildExternalAiPrompt,
  parseAiProgramme,
  canonicalAiDraft,
} from "@/lib/ai-programme";
import {
  builderDocumentSchema,
  type BuilderDocument,
} from "@/lib/programme-builder";
import { builderCatalogue } from "./programme-builder";
import { getActiveProgramme } from "./active-programme";
import { revisionMuscles } from "@/lib/exercise-revisions";
import { LibraryConflict } from "./exercise-library";
type Db = PrismaClient | Prisma.TransactionClient;
async function target(db: Db, actor: AuthenticatedUser, userId: string) {
  assertAdminUser(actor);
  const user = await db.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true, status: true },
  });
  if (!user || user.role !== "USER" || user.status !== "ACTIVE")
    throw new LibraryConflict("Select an active trainee account.");
  return user;
}
export async function exportAiCoachingContext(
  db: PrismaClient,
  actor: AuthenticatedUser,
  userId: string,
) {
  await target(db, actor, userId);
  const [profile, program, history, equipment, data, programmes] =
    await Promise.all([
      db.onboardingProfile.findUnique({ where: { userId } }),
      getActiveProgramme(db, userId),
      db.workoutSession.findMany({
        where: { userId, status: "COMPLETED", completedAt: { not: null } },
        orderBy: { completedAt: "desc" },
        take: 12,
        include: {
          exerciseSessions: {
            orderBy: { position: "asc" },
            include: {
              exerciseRevision: true,
              setLogs: {
                where: { completedAt: { not: null } },
                orderBy: { setNumber: "asc" },
                take: 20,
              },
            },
          },
        },
      }),
      db.equipment.findMany({
        where: { available: true },
        select: { id: true, slug: true, name: true, type: true },
        orderBy: { name: "asc" },
      }),
      builderCatalogue(db),
      db.workoutProgram.findMany({
        where: { userId },
        select: { slug: true, name: true, status: true, isDemo: true },
      }),
    ]);
  const context = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    subject: "selected-trainee",
    profile: profile
      ? {
          goal: profile.goal,
          experience: profile.experience,
          trainingDaysPerWeek: profile.trainingDaysPerWeek,
          sessionLengthMinutes: profile.sessionLengthMinutes,
          trainingPreferences: profile.trainingPreferences,
          cardioPreference: profile.cardioPreference,
          age: profile.age,
          heightCm: profile.heightCm,
          weightKg: profile.weightKg === null ? null : Number(profile.weightKg),
          outsideGymActivity: profile.outsideGymActivity,
          averageDailySteps: profile.averageDailySteps,
          hasLimitations: profile.hasLimitations,
          limitationAreas: profile.limitationAreas,
          limitationsText: profile.limitationsText,
          limitationReviewRequired: profile.limitationReviewRequired,
          personalPriorities: profile.personalPriorities,
          additionalNotes: profile.additionalNotes,
        }
      : null,
    availableEquipment: equipment,
    existingProgrammes: programmes,
    currentProgramme: program?.activeVersion
      ? {
          name: program.name,
          slug: program.slug,
          version: program.activeVersion.versionNumber,
          notes: program.activeVersion.notes,
          weeklySchedule: program.activeVersion.weeklySchedule,
          days: program.activeVersion.days.map((d) => ({
            slug: d.slug,
            name: d.name,
            exercises: d.workoutExercises.map((e) => ({
              exerciseId: e.exerciseId,
              exerciseRevisionId: e.exerciseRevisionId,
              name:
                (e.exerciseRevision?.snapshot as { name?: string })?.name ??
                e.exercise.name,
              sets: e.sets,
              measurementType: e.measurementType,
              targetReps:
                e.measurementType === "REPETITIONS" ? e.targetReps : null,
              targetDurationSeconds: e.targetDurationSeconds,
              loadTrackingType: e.loadTrackingTypeSnapshot,
              loadEntryMode: e.loadEntryModeSnapshot,
              plannedLoadValue:
                e.plannedLoadValue === null ? null : Number(e.plannedLoadValue),
              legacyWeightKg:
                e.plannedWeightKg === null ? null : Number(e.plannedWeightKg),
              restSeconds: e.restSeconds,
              targetRpe: e.targetRpe,
              progressionTarget: e.progressionTarget,
              coachingNotes: e.coachingNotes,
            })),
          })),
        }
      : null,
    historyScope:
      "Latest 12 completed server-synchronised workouts; at most 20 completed sets per exercise. Unfinished workouts and pending device mutations are excluded. Legacy null load conventions are unknown; do not reinterpret them.",
    performanceHistory: history.map((w) => ({
      date: w.completedAt?.toISOString(),
      workout: w.workoutDayNameSnapshot,
      exercises: w.exerciseSessions.map((e) => ({
        exerciseId: e.exerciseId,
        exerciseRevisionId: e.exerciseRevisionId,
        name: e.exerciseNameSnapshot,
        measurementType: e.measurementType,
        loadTrackingType: e.loadTrackingTypeSnapshot,
        loadEntryMode: e.loadEntryModeSnapshot,
        loadMultiplier:
          e.loadMultiplierSnapshot === null
            ? null
            : Number(e.loadMultiplierSnapshot),
        muscles: revisionMuscles(e.exerciseRevision, []),
        targetRpe: e.targetRpe,
        coachingNotes: e.coachingNotes,
        sets: e.setLogs.map((s) => ({
          reps: s.actualReps,
          durationSeconds: s.actualDurationSeconds,
          loadValue: s.loadValue === null ? null : Number(s.loadValue),
          legacyWeightKg: s.weightKg === null ? null : Number(s.weightKg),
          effort: s.effort,
          notes: s.notes,
        })),
      })),
    })),
    catalogue: data.catalogue
      .filter((e) => e.active && e.available && e.revisionId)
      .map((e) => ({
        ...e,
        exerciseId: e.id,
        exerciseRevisionId: e.revisionId,
        instructions:
          data.rows.find((r) => r.id === e.id)?.instructions ?? null,
        techniqueGuidance:
          data.rows.find((r) => r.id === e.id)?.techniqueGuidance ?? null,
        imagePath: undefined,
        videoPath: undefined,
      })),
  };
  return {
    context: { ...context, outputSchema: aiProgrammeJsonSchema },
    prompt: buildExternalAiPrompt(context),
  };
}
export async function validateAiCoachingProgramme(
  db: Db,
  actor: AuthenticatedUser,
  userId: string,
  raw: string,
) {
  await target(db, actor, userId);
  const data = await builderCatalogue(db);
  const document = parseAiProgramme(raw, data.catalogue);
  if (
    await db.workoutProgram.findUnique({
      where: { userId_slug: { userId, slug: document.slug } },
      select: { id: true },
    })
  )
    throw new LibraryConflict(
      "programme.slug: this trainee already has a programme with that slug. Choose a new slug to preserve the existing programme.",
    );
  return document;
}
export async function importAiCoachingDraft(
  db: PrismaClient,
  actor: AuthenticatedUser,
  userId: string,
  raw: string,
) {
  assertAdminUser(actor);
  return db.$transaction(
    async (tx) => {
      const document = await validateAiCoachingProgramme(
        tx,
        actor,
        userId,
        raw,
      );
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`ai-draft:${actor.id}:${userId}:${document.slug}`},0))`;
      const candidates = await tx.programmeDraft.findMany({
        where: {
          authorId: actor.id,
          traineeId: userId,
          archivedAt: null,
          publishedAt: null,
          programId: null,
          document: { path: ["slug"], equals: document.slug },
        },
      });
      const identical = candidates.find((d) => {
        const parsed = builderDocumentSchema.safeParse(d.document);
        return (
          parsed.success &&
          canonicalAiDraft(parsed.data) === canonicalAiDraft(document)
        );
      });
      if (identical) return { draftId: identical.id, reused: true };
      const draft = await tx.programmeDraft.create({
        data: {
          authorId: actor.id,
          traineeId: userId,
          activate: false,
          document: document as unknown as Prisma.InputJsonValue,
        },
      });
      return { draftId: draft.id, reused: false };
    },
    {
      isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
      timeout: 30000,
    },
  );
}
export function aiDraftSummary(document: BuilderDocument) {
  return {
    name: document.name,
    days: document.days.map((d) => ({
      name: d.name,
      exercises: d.exercises.length,
    })),
    exerciseCount: document.days.reduce((n, d) => n + d.exercises.length, 0),
  };
}
