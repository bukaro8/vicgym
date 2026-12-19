import { readObservation, type TrainingSettings } from "@/lib/training-config";
import { recommendProgression } from "@/lib/progression";
import type { PrismaClient } from "@/generated/prisma/client";
import type {
  OfflineCatalogueExercise,
  OfflineExercise,
} from "@/lib/offline-types";
import {
  analyseTraining,
  type TrainingExposure,
} from "@/lib/training-performance";
import { restTimerTarget } from "@/lib/coaching-duration";
import { completedExerciseFilter } from "./performance-history";

type Target = OfflineExercise | OfflineCatalogueExercise;

export function unresolvedExerciseRestrictions(
  profile?: {
    exerciseRestrictions: string | null;
    limitationsConfirmed: boolean;
    limitationReviewRequired: boolean;
  } | null,
) {
  return (
    !!profile?.exerciseRestrictions?.trim() ||
    (!!profile?.limitationReviewRequired && !profile.limitationsConfirmed)
  );
}

export function trainingConfiguration(revision: {
  id: string;
  snapshot: unknown;
}) {
  const saved = revision.snapshot as {
    equipment?: { id: string }[];
    repMode?: string;
    loadMultiplier?: number;
    name?: string;
    movementPattern?: string;
    variationTags?: string[];
    instructions?: string;
    techniqueGuidance?: string;
  } | null;
  if (
    !saved?.equipment ||
    !saved.repMode ||
    !saved.name ||
    saved.loadMultiplier == null
  )
    return revision.id;
  return JSON.stringify([
    saved.name,
    saved.movementPattern ?? null,
    [...(saved.variationTags ?? [])].sort(),
    saved.repMode,
    Number(saved.loadMultiplier),
    saved.equipment.map((e) => e.id).sort(),
    saved.instructions,
    saved.techniqueGuidance,
  ]);
}

function seriesKey(
  id: string,
  config: string,
  type: string,
  load?: string | null,
  mode?: string | null,
) {
  return JSON.stringify([id, config, type, load, mode]);
}

export async function prepareTrainingInsights(
  db: Pick<PrismaClient, "exerciseSession" | "exerciseRevision">,
  userId: string,
  targets: Target[],
  settings?: TrainingSettings,
  restrictions?: {
    excluded: string[];
    equipment?: string[];
    freeText?: boolean;
  },
) {
  const eligible = targets.filter(
    (e) => e.exerciseRevisionId && e.loadTrackingType && e.loadEntryMode,
  );
  if (!eligible.length) return;
  const revisions = await db.exerciseRevision.findMany({
    where: {
      id: { in: [...new Set(eligible.map((e) => e.exerciseRevisionId!))] },
    },
    select: { id: true, exerciseId: true, snapshot: true },
  });
  const keys = new Map(
    revisions.map((r) => [
      r.id,
      { id: r.exerciseId, key: trainingConfiguration(r) },
    ]),
  );
  const rows = await db.exerciseSession.findMany({
    where: {
      ...completedExerciseFilter,
      exerciseId: { in: [...new Set(eligible.map((e) => e.exerciseId))] },
      exerciseRevisionId: { not: null },
      workoutSession: {
        userId,
        status: "COMPLETED",
        completedAt: { not: null },
      },
    },
    select: {
      exerciseId: true,
      exerciseRevisionId: true,
      measurementType: true,
      loadTrackingTypeSnapshot: true,
      loadEntryModeSnapshot: true,
      plannedSets: true,
      exerciseRevision: {
        select: { id: true, snapshot: true, provenance: true, createdAt: true },
      },
      workoutSession: {
        select: {
          id: true,
          completedAt: true,
          startedAt: true,
        },
      },
      setLogs: {
        where: { completedAt: { not: null } },
        orderBy: { setNumber: "asc" },
        select: {
          setNumber: true,
          measurementType: true,
          actualReps: true,
          targetReps: true,
          targetDurationSeconds: true,
          loadTrackingType: true,
          restPeriod: {
            select: {
              status: true,
              configuredSeconds: true,
              adjustments: true,
            },
          },
          actualDurationSeconds: true,
          loadValue: true,
          effort: true,
          trainingObservation: true,
        },
      },
    },
  });
  const series = new Map<string, Map<string, TrainingExposure>>();
  for (const row of rows) {
    // Historical backfills describe the catalogue at migration time. Later
    // workouts actually used the pinned definition, even if it began as a backfill.
    if (
      !row.exerciseRevision ||
      (row.exerciseRevision.provenance === "RECONSTRUCTED" &&
        row.workoutSession.startedAt < row.exerciseRevision.createdAt)
    )
      continue;
    const key = seriesKey(
      row.exerciseId,
      trainingConfiguration(row.exerciseRevision),
      row.measurementType,
      row.loadTrackingTypeSnapshot,
      row.loadEntryModeSnapshot,
    );
    const external =
      row.loadTrackingTypeSnapshot === "KILOGRAM" ||
      row.loadTrackingTypeSnapshot === "MACHINE_LEVEL";
    const sets = row.setLogs.flatMap((set) => {
      const work =
        row.measurementType === "DURATION"
          ? set.actualDurationSeconds
          : set.actualReps;
      const load = set.loadValue == null ? null : Number(set.loadValue);
      if (
        set.measurementType !== row.measurementType ||
        work == null ||
        work <= 0 ||
        (set.loadTrackingType != null &&
          set.loadTrackingType !== row.loadTrackingTypeSnapshot) ||
        (external && load === null)
      )
        return [];
      return [
        {
          number: set.setNumber,
          load: external ? load : null,
          work,
          target:
            row.measurementType === "DURATION"
              ? (set.targetDurationSeconds ?? undefined)
              : set.targetReps,
          ...(set.restPeriod?.status === "COMPLETED"
            ? {
                restSeconds:
                  restTimerTarget(set.restPeriod).targetSeconds ?? undefined,
              }
            : {}),
          effort: set.effort,
          ...(set.trainingObservation
            ? { observation: readObservation(set.trainingObservation) }
            : {}),
        },
      ];
    });
    if (!sets.length) continue;
    const sessions = series.get(key) ?? new Map<string, TrainingExposure>();
    const session = sessions.get(row.workoutSession.id) ?? {
      date: row.workoutSession.completedAt!.toISOString(),
      plannedSets: row.plannedSets,
      sets: [],
    };
    session.sets.push(...sets);
    sessions.set(row.workoutSession.id, session);
    series.set(key, sessions);
  }
  const asOf = new Date().toISOString();
  for (const e of eligible) {
    const pin = keys.get(e.exerciseRevisionId!);
    if (pin?.id !== e.exerciseId) continue;
    const sessions = series.get(
      seriesKey(
        e.exerciseId,
        pin.key,
        e.measurementType ?? "REPETITIONS",
        e.loadTrackingType,
        e.loadEntryMode,
      ),
    );
    if (settings) {
      e.deload =
        settings.recovery === "DELOAD" &&
        settings.recoveryAt != null &&
        Date.parse(asOf) - Date.parse(settings.recoveryAt) < 86400000;
      const equipment = (
        revisions.find((r) => r.id === e.exerciseRevisionId)?.snapshot as {
          equipment?: { id: string }[];
        } | null
      )?.equipment;
      const restricted =
        restrictions?.excluded.includes(e.exerciseId) ||
        (restrictions?.equipment &&
          (!equipment ||
            equipment.some(
              (item) => !restrictions.equipment!.includes(item.id),
            )));
      const guidance = settings.guidance.find(
        (item) => item.exerciseId === e.exerciseId,
      );
      if ("position" in e && guidance) e.guidance = guidance;
      const config = settings.exercises.find(
        (c) =>
          c.exerciseId === e.exerciseId &&
          c.revisionId === e.exerciseRevisionId,
      );
      e.progression = recommendProgression(
        [...(sessions?.values() ?? [])],
        config,
        settings,
        {
          asOf,
          holdWeight: guidance?.hold,
          restriction: restricted
            ? "This exercise is restricted in your saved training profile."
            : restrictions?.freeText
              ? "Review your recorded exercise restrictions before changing this workload."
              : undefined,
          restSeconds:
            "restSeconds" in e ? e.restSeconds : (e.defaultRestSeconds ?? 60),
          plannedSets: "plannedSets" in e ? e.plannedSets : 3,
          objective: settings.objective,
          loadType: e.loadTrackingType!,
          loadMode: e.loadEntryMode!,
          measurement: e.measurementType ?? "REPETITIONS",
        },
      );
    }
    if (sessions) e.insights = analyseTraining([...sessions.values()], asOf);
  }
}
