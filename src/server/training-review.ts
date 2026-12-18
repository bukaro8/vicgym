import { compareTraining, strongestSet } from "@/lib/training-performance";
import { trainingConfiguration } from "./training-insights";
import type { PrismaClient } from "@/generated/prisma/client";
import { revisionMuscles } from "@/lib/exercise-revisions";
import { readObservation } from "@/lib/training-config";
import { londonWeekRange } from "./weekly-review";

export async function trainingReview(
  db: PrismaClient,
  userId: string,
  sessionId?: string,
) {
  const range = londonWeekRange();
  const recent = await db.workoutSession.findMany({
    where: {
      userId,
      status: "COMPLETED",
      completedAt: sessionId
        ? { not: null }
        : {
            gte: new Date(range.start.getTime() - 7 * 86400000),
            lt: range.end,
          },
      ...(sessionId ? { id: sessionId } : {}),
    },
    orderBy: { completedAt: "desc" },
    include: {
      exerciseSessions: {
        orderBy: { position: "asc" },
        include: {
          exerciseRevision: true,
          exercise: { include: { muscles: { include: { muscle: true } } } },
          setLogs: {
            where: { completedAt: { not: null } },
            orderBy: { setNumber: "asc" },
          },
        },
      },
    },
  });
  type MuscleWeek = {
    name: string;
    primary: number;
    secondary: number;
    unclassified: number;
    previousPrimary: number;
    previousSecondary: number;
    exercises: Set<string>;
  };
  const muscles = new Map<string, MuscleWeek>();
  const comparable = new Map<
    string,
    {
      name: string;
      current: ReturnType<typeof strongestSet>;
      previous: ReturnType<typeof strongestSet>;
    }
  >();
  const workouts = recent.map((w) => ({
    date: w.completedAt!.toISOString().slice(0, 10),
    exercises: w.exerciseSessions
      .filter((e) => e.setLogs.length)
      .map((e) => {
        const sets = e.setLogs.map((s) => ({
          number: s.setNumber,
          load: s.loadValue === null ? null : Number(s.loadValue),
          reps: s.actualReps,
          seconds: s.actualDurationSeconds,
          effort: s.effort,
          observation: readObservation(s.trainingObservation),
        }));
        const working = sets.filter(
          (s) => s.observation?.kind === "WORKING",
        ).length;
        const unknown = sets.filter((s) => !s.observation).length;
        const current = !!sessionId || w.completedAt! >= range.start;
        if (
          e.exerciseRevision &&
          e.loadTrackingTypeSnapshot &&
          e.loadEntryModeSnapshot &&
          (e.exerciseRevision.provenance !== "RECONSTRUCTED" ||
            w.startedAt >= e.exerciseRevision.createdAt)
        ) {
          const weighted =
            e.loadTrackingTypeSnapshot === "KILOGRAM" ||
            e.loadTrackingTypeSnapshot === "MACHINE_LEVEL";
          const key = JSON.stringify([
            e.exerciseId,
            trainingConfiguration(e.exerciseRevision),
            e.measurementType,
            e.loadTrackingTypeSnapshot,
            e.loadEntryModeSnapshot,
            e.position,
          ]);
          const top = strongestSet(
            sets.flatMap((s) => {
              const work =
                e.measurementType === "DURATION" ? s.seconds : s.reps;
              return work &&
                s.observation?.kind === "WORKING" &&
                !s.observation.deload &&
                (!weighted || s.load !== null)
                ? [{ number: s.number, load: s.load, work, effort: s.effort }]
                : [];
            }),
          );
          const evidence = comparable.get(key) ?? {
            name: e.exerciseNameSnapshot,
            current: null,
            previous: null,
          };
          if (top && current && !evidence.current) evidence.current = top;
          if (top && !current && !evidence.previous) evidence.previous = top;
          comparable.set(key, evidence);
        }
        for (const m of revisionMuscles(
          e.exerciseRevision,
          e.exercise.muscles,
        )) {
          const entry = muscles.get(m.muscle.name) ?? {
            name: m.muscle.name,
            primary: 0,
            secondary: 0,
            unclassified: 0,
            previousPrimary: 0,
            previousSecondary: 0,
            exercises: new Set<string>(),
          };
          if (current) {
            if (m.role === "PRIMARY") entry.primary += working;
            else entry.secondary += working;
            entry.unclassified += unknown;
            if (working) entry.exercises.add(e.exerciseNameSnapshot);
          } else if (m.role === "PRIMARY") entry.previousPrimary += working;
          else entry.previousSecondary += working;
          muscles.set(entry.name, entry);
        }
        return {
          exercise: e.exerciseNameSnapshot,
          position: e.position,
          tracking: e.loadTrackingTypeSnapshot,
          entry: e.loadEntryModeSnapshot,
          restTargetSeconds: e.restSeconds,
          working,
          unclassified: unknown,
          sets,
        };
      }),
  }));
  const trends = [...comparable.values()]
    .filter((e) => e.current && e.previous)
    .map((e) => ({
      exercise: e.name,
      comparison: compareTraining(e.current, e.previous),
    }));
  const overlapReview = [...muscles.values()]
    .filter(
      (m) =>
        m.exercises.size > 1 &&
        m.primary + m.secondary > m.previousPrimary + m.previousSecondary &&
        [...m.exercises].some((name) =>
          trends.some(
            (e) =>
              e.exercise === name &&
              ["Stable performance", "Reduced performance"].includes(
                e.comparison,
              ),
          ),
        ),
    )
    .map((m) => m.name);
  return {
    week: range.start.toISOString(),
    workouts,
    trends,
    overlapReview,
    muscles: [...muscles.values()].map((m) => ({
      ...m,
      exercises: [...m.exercises],
    })),
  };
}
