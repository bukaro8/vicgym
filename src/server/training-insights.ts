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
import { completedExerciseFilter } from "./performance-history";

type Target = OfflineExercise | OfflineCatalogueExercise;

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
      position: true,
      exerciseRevision: {
        select: { id: true, snapshot: true, provenance: true, createdAt: true },
      },
      workoutSession: {
        select: {
          id: true,
          completedAt: true,
          startedAt: true,
          exerciseSessions: { select: { position: true, plannedSets: true } },
        },
      },
      setLogs: {
        where: { completedAt: { not: null } },
        orderBy: { setNumber: "asc" },
        select: {
          setNumber: true,
          measurementType: true,
          actualReps: true,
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
        (external && load === null)
      )
        return [];
      return [
        {
          number: set.setNumber,
          load: external ? load : null,
          work,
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
      position: row.position,
      precedingSets: row.workoutSession.exerciseSessions
        ?.filter((e) => e.position < row.position)
        .reduce((total, e) => total + e.plannedSets, 0),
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
      if ("position" in e && !e.isAdHoc && sessions) {
        const config = settings.exercises.find(
          (c) =>
            c.exerciseId === e.exerciseId &&
            c.revisionId === e.exerciseRevisionId,
        );
        e.progression = recommendProgression(
          [...sessions.values()],
          config,
          settings,
          {
            asOf,
            position: e.position,
            precedingSets: e.precedingSets,
            restSeconds: e.restSeconds,
            plannedSets: e.plannedSets,
            objective: settings.objective,
            loadType: e.loadTrackingType!,
            loadMode: e.loadEntryMode!,
            measurement: e.measurementType ?? "REPETITIONS",
          },
        );
      }
    }
    if (sessions) e.insights = analyseTraining([...sessions.values()], asOf);
  }
}
