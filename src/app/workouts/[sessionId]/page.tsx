import { readObservation, readTrainingSettings } from "@/lib/training-config";
import { memberPreferences } from "@/server/member-preferences";
import { prepareTrainingInsights, unresolvedExerciseRestrictions } from "@/server/training-insights";
import { preparePreviousPerformance } from "@/server/performance-history";
import type { RoutePageProps } from "@/lib/page-props";
import { notFound, redirect } from "next/navigation";
import { WorkoutList } from "@/components/workout-list";
import { getExercisePrimaryMedia, getExerciseVideoMedia } from "@/lib/exercise-media";
import {revisionRepMode} from "@/lib/exercise-revisions";
import type { OfflineWorkout } from "@/lib/offline-types";
import { getPrisma } from "@/lib/prisma";
import { requireCurrentUser } from "@/server/auth";

export const dynamic = "force-dynamic";
export default async function WorkoutSessionPage({ params }: RoutePageProps<{ sessionId: string }>) {
  const { sessionId } = await params;
  const user = await requireCurrentUser();
  const prisma = getPrisma();
  const readAt = new Date().toISOString();
  const session = await prisma.workoutSession.findFirst({
    where: { id: sessionId, userId: user.id },
    include: {
      programVersion: { include: { program: true } },
      workoutDay: true,
      exerciseSessions: {
        orderBy: { position: "asc" },
        include: {
          exerciseRevision:true,
          setLogs: { orderBy: { setNumber: "asc" } },
          exercise: { include: { media: { orderBy: { sortOrder: "asc" } }, equipment: { include: { media: { orderBy: { sortOrder: "asc" } } } }, muscles: { include: { muscle: true } } } },
        },
      },
    },
  });
  if (!session) notFound();
  if (session.status === "COMPLETED") redirect(`/workouts/${sessionId}/summary`);
  const catalogueExercises = await prisma.exercise.findMany({ where: { active: true, deletedAt: null, mergedIntoId: null, requiredEquipment: { none: { equipment: { available: false } } }, OR: [{ equipmentId: null }, { equipment: { available: true } }] }, orderBy: { name: "asc" }, include: { muscles:{include:{muscle:true}}, requiredEquipment:{include:{equipment:true}}, media: { orderBy: { sortOrder: "asc" } }, equipment: { include: { media: { orderBy: { sortOrder: "asc" } } } } } });
  const snapshot: OfflineWorkout = { schemaVersion: 2, id: session.id, programId: session.programVersion.program.id, programSlug: session.programVersion.program.slug, programName: session.programVersion.program.name, programVersionId: session.programVersionId, programVersionNumber: session.programVersion.versionNumber, workoutDayId: session.workoutDayId, workoutDaySlug: session.workoutDay.slug, status: "IN_PROGRESS", workoutDayName: session.workoutDayNameSnapshot, startedAt: session.startedAt.toISOString(), completedAt: null, cardioPlanned: session.cardioPlanned, cardioStartedAt: session.cardioStartedAt?.toISOString() ?? null, cardioStoppedAt: session.cardioStoppedAt?.toISOString() ?? null, cardioDurationSeconds: session.cardioDurationSeconds, currentExerciseId: session.exerciseSessions[0]?.id ?? null, updatedAt: readAt, exercises: session.exerciseSessions.map((item) => { const image = getExercisePrimaryMedia(item.exercise); return { id: item.id, repMode:revisionRepMode(item.exerciseRevision,item.exercise.repMode), exerciseRevisionId: item.exerciseRevisionId, exerciseId: item.exerciseId, slug: item.exercise.slug, name: item.exerciseNameSnapshot, position: item.position, measurementType: item.measurementType, targetDurationSeconds: item.targetDurationSeconds, plannedSets: item.plannedSets, targetRpe: item.targetRpe, progressionTarget: item.progressionTarget, coachingNotes: item.coachingNotes, targetReps: item.targetReps, restSeconds: item.restSeconds, autoRest: item.autoRest, isAdHoc: item.isAdHoc, loadTrackingType: item.loadTrackingTypeSnapshot, loadEntryMode: item.loadEntryModeSnapshot, equipmentName: item.exercise.equipment?.name ?? null, imagePath: image?.storagePath ?? null, videoPath: getExerciseVideoMedia(item.exercise)?.sourceUrl ?? getExerciseVideoMedia(item.exercise)?.storagePath ?? null, sets: item.setLogs.map((set) => ({ observation: readObservation(set.trainingObservation) ?? undefined, id: set.id, measurementType: set.measurementType, targetDurationSeconds: set.targetDurationSeconds, actualDurationSeconds: set.actualDurationSeconds, setNumber: set.setNumber, targetReps: set.targetReps, actualReps: set.actualReps, weightKg: set.weightKg === null ? null : Number(set.weightKg), loadValue: set.loadValue === null ? null : Number(set.loadValue), loadTrackingType: set.loadTrackingType, completedAt: set.completedAt?.toISOString() ?? null, notes: set.notes, effort: set.effort })) }; }), catalogue: catalogueExercises.map((exercise) => { const image = getExercisePrimaryMedia(exercise); return { aliases:exercise.aliases, muscles:exercise.muscles.map(m=>({name:m.muscle.name,role:m.role})), equipment:[...new Set([...exercise.requiredEquipment.map(r=>r.equipment.name),...(exercise.equipment?[exercise.equipment.name]:[])])], repMode:exercise.repMode, exerciseRevisionId: exercise.currentRevisionId, measurementType: exercise.measurementType, defaultDurationSeconds: exercise.defaultDurationSeconds, defaultRestSeconds: exercise.defaultRestSeconds, exerciseId: exercise.id, slug: exercise.slug, name: exercise.name, defaultTargetReps: exercise.defaultTargetReps, loadTrackingType: exercise.loadTrackingType, loadEntryMode: exercise.loadEntryMode, equipmentName: exercise.equipment?.name ?? null, imagePath: image?.storagePath ?? null, videoPath: getExerciseVideoMedia(exercise)?.sourceUrl ?? getExerciseVideoMedia(exercise)?.storagePath ?? null }; }) };
  const targets = [...snapshot.exercises, ...(snapshot.catalogue ?? [])];
  const settings = await prisma.appSettings.findUnique({ where:{userId:user.id},select:{trainingSettings:true} });
  const [profile, preferences] = await Promise.all([
    prisma.onboardingProfile.findUnique({where:{userId:user.id}}), memberPreferences(prisma,user.id),
  ]);
  const restrictions = {excluded:[...(profile?.excludedExerciseIds ?? []),...preferences.excluded],
    equipment:profile?.equipmentRestricted ? profile.availableEquipmentIds : undefined,
    freeText:unresolvedExerciseRestrictions(profile)};
  await Promise.all([preparePreviousPerformance(prisma, user.id, targets), prepareTrainingInsights(prisma, user.id, targets, readTrainingSettings(settings?.trainingSettings), restrictions)]);
  return <WorkoutList sessionId={sessionId} snapshot={snapshot} newerProgrammeVersionActive={session.programVersion.program.activeVersionId !== session.programVersionId}/>;
}
