import { progressionDefaults } from "@/lib/training-methodology";
import { readObservation, type TrainingSettings } from "@/lib/training-config";
import { recentWorkingHistory, recommendProgression } from "@/lib/progression";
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
  const eligible = targets;
  if (!eligible.length) return;
  const revisions = await db.exerciseRevision.findMany({
    where: {
      id: { in: [...new Set(eligible.flatMap((e) => e.exerciseRevisionId ? [e.exerciseRevisionId] : []))] },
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
          weightKg: true,
          effort: true,
          trainingObservation: true,
        },
      },
    },
  });
  const series = new Map<string, Map<string, TrainingExposure>>();
  for (const row of rows) {
    const legacy = row.loadTrackingTypeSnapshot == null && row.loadEntryModeSnapshot == null;
    if (!legacy && (!row.loadTrackingTypeSnapshot || !row.loadEntryModeSnapshot)) continue;
    // Backfilled catalogue details did not exist when the set was logged.
    // Recorded native load semantics can establish a baseline, but not an increase.
    const reconstructed = row.exerciseRevision?.provenance === "RECONSTRUCTED" &&
      row.workoutSession.startedAt < row.exerciseRevision.createdAt;
    const key = seriesKey(
      row.exerciseId,
      row.exerciseRevision ? trainingConfiguration(row.exerciseRevision) : "unpinned",
      row.measurementType,
      row.loadTrackingTypeSnapshot,
      row.loadEntryModeSnapshot,
    );
    const external = legacy || row.loadTrackingTypeSnapshot === "KILOGRAM" ||
      row.loadTrackingTypeSnapshot === "MACHINE_LEVEL";
    const sets = row.setLogs.flatMap((set) => {
      const work =
        row.measurementType === "DURATION"
          ? set.actualDurationSeconds
          : set.actualReps;
      const storedLoad = legacy ? set.weightKg : set.loadValue;
      const load = storedLoad == null ? null : Number(storedLoad);
      if (
        set.measurementType !== row.measurementType ||
        work == null ||
        work <= 0 ||
        (set.loadTrackingType != null &&
          set.loadTrackingType !== row.loadTrackingTypeSnapshot) ||
        (external && !legacy && load === null) ||
        (load !== null && (!Number.isFinite(load) || load < 0 ||
          (row.loadTrackingTypeSnapshot === "MACHINE_LEVEL" && !Number.isInteger(load))))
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
      ...(reconstructed ? { baselineOnly: true } : {}),
      sets: [],
    };
    session.sets.push(...sets);
    sessions.set(row.workoutSession.id, session);
    series.set(key, sessions);
  }
  const asOf = new Date().toISOString();
  for (const e of eligible) {
    const pin = keys.get(e.exerciseRevisionId!);
    if (e.exerciseRevisionId && pin?.id !== e.exerciseId) continue;
    const sessions = series.get(
      seriesKey(
        e.exerciseId,
        pin?.key ?? "unpinned",
        e.measurementType ?? "REPETITIONS",
        e.loadTrackingType,
        e.loadEntryMode,
      ),
    );
    if (settings) {
      const recoveryAge = settings.recoveryAt ? Date.parse(asOf) - Date.parse(settings.recoveryAt) : Infinity;
      e.deload = settings.recovery === "DELOAD" && recoveryAge >= 0 && recoveryAge < 86400000;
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
      if (guidance) e.guidance = guidance;
      const config = settings.exercises.find(
        (c) =>
          c.exerciseId === e.exerciseId &&
          c.revisionId === e.exerciseRevisionId,
      );
      const recorded = recentWorkingHistory([...(sessions?.values() ?? [])], asOf);
      const working = recorded.filter((item) => !item.sets.some((set) => set.observation?.deload)).slice(0, progressionDefaults.exposureWindow);
      // Keep the latest exposure as well when it was a deload. Its discomfort
      // still needs to be considered by the same engine on the offline client.
      const history = recorded[0] && !working.includes(recorded[0]) ? [recorded[0], ...working] : working;
      const input = {
        asOf,
        holdWeight: guidance?.hold,
        restriction: restricted ? "This exercise is restricted in your saved training profile." : undefined,
        reviewRestriction: restrictions?.freeText,
        restSeconds: "restSeconds" in e ? e.restSeconds : (e.defaultRestSeconds ?? 60),
        plannedSets: "plannedSets" in e ? e.plannedSets : 3,
        objective: settings.objective,
        loadType: e.loadTrackingType,
        measurement: e.measurementType ?? "REPETITIONS",
      };
      const { loadIncreaseExposures, minimumRir, maxKgStepPercent, breakDays, minimumRecoveryHours, recovery, recoveryAt } = settings;
      const limits = { loadIncreaseExposures, minimumRir, maxKgStepPercent, breakDays, minimumRecoveryHours, recovery, recoveryAt };
      e.progressionEvidence = { history, config, settings: limits, input };
      e.progression = recommendProgression(history, config, limits, input);
    }
    if (sessions) e.insights = analyseTraining([...sessions.values()], asOf);
  }
}
