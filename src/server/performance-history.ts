import type { PrismaClient } from "@/generated/prisma/client";
import { formatLoad } from "@/lib/load-tracking";
import type { OfflineExercise } from "@/lib/offline-types";

// Filter the parent exercise session before choosing the most recent performance.
export const completedExerciseFilter = {
  setLogs: { some: { completedAt: { not: null } } },
};

type PerformanceTarget = Pick<OfflineExercise, "exerciseId" | "measurementType" | "loadTrackingType" | "loadEntryMode" | "previousPerformance">;

export async function preparePreviousPerformance(prisma: Pick<PrismaClient, "exerciseSession">, userId: string, exercises: PerformanceTarget[]) {
  const history = await prisma.exerciseSession.findMany({
    where: { ...completedExerciseFilter, exerciseId: { in: exercises.map(e => e.exerciseId) }, workoutSession: { userId, status: "COMPLETED", completedAt: { not: null } } },
    orderBy: { workoutSession: { completedAt: "desc" } },
    distinct: ["exerciseId", "measurementType", "loadTrackingTypeSnapshot", "loadEntryModeSnapshot"],
    include: { setLogs: { where: { completedAt: { not: null } }, orderBy: { setNumber: "asc" } } },
  });
  for (const exercise of exercises) {
    const previous = history.find((item) => (item.measurementType ?? "REPETITIONS") === (exercise.measurementType ?? "REPETITIONS") && item.exerciseId === exercise.exerciseId && item.loadTrackingTypeSnapshot === exercise.loadTrackingType && item.loadEntryModeSnapshot === exercise.loadEntryMode);
    exercise.previousPerformance = previous?.setLogs.map(set => {
      const load = formatLoad(previous.loadTrackingTypeSnapshot, previous.loadEntryModeSnapshot,
        set.loadValue === null ? null : Number(set.loadValue),
        { blank: "—", legacyWeightKg: set.weightKg === null ? null : Number(set.weightKg) });
      const performed = set.measurementType === "DURATION"
        ? `${set.actualDurationSeconds ?? "?"}s` : set.actualReps ?? "?";
      return `Set ${set.setNumber}: ${load} × ${performed}`;
    }) ?? [];
  }
}
