import { expect, it } from "vitest";

import { recommendProgression, type ProgressionEvidence } from "./progression";
import { readTrainingSettings } from "./training-config";
import { progressionAfterExercise } from "./workout-progression";
import type { OfflineSet } from "./offline-types";

it("recalculates after the exercise is complete using the same evidence in a cached workout", () => {
  const logged = [
    { number: 1, load: 16, work: 12, target: 12, effort: "EASY" as const },
    { number: 2, load: 16, work: 12, target: 12, effort: "EASY" as const },
  ];
  const evidence: ProgressionEvidence = {
    settings: readTrainingSettings({}),
    config: { exerciseId: "press", revisionId: "pin", pattern: "STRAIGHT", loads: [16, 18], minReps: 8, maxReps: 12 },
    input: { asOf: "2026-12-17T10:00:00Z", measurement: "REPETITIONS", loadType: "KILOGRAM", objective: "HYPERTROPHY", plannedSets: 2, restSeconds: 90 },
    history: ["2026-12-13T10:00:00Z", "2026-12-15T10:00:00Z"].map((date) => ({ date, plannedSets: 2, sets: logged })),
  };
  const sets: OfflineSet[] = logged.map((set) => ({
    id: String(set.number), setNumber: set.number, targetReps: set.target, actualReps: set.work,
    loadValue: set.load, weightKg: null, effort: set.effort, completedAt: "2026-12-17T10:20:00Z",
  }));
  expect(progressionAfterExercise(evidence, [{ ...sets[0], completedAt: null }, sets[1]], false)).toBeNull();
  const cached: ProgressionEvidence = JSON.parse(JSON.stringify(evidence));
  const preview = progressionAfterExercise(cached, sets, false);
  const next = recommendProgression(
    [...evidence.history, { date: sets[1].completedAt!, plannedSets: 2, sets: logged }],
    evidence.config, evidence.settings, { ...evidence.input, asOf: "2026-12-19T10:00:00Z" },
  );
  expect(preview?.sets).toEqual(next.sets);
  expect(preview?.sets.map((set) => [set.load, set.work])).toEqual([[18, 8], [18, 8]]);
  expect(progressionAfterExercise(cached, sets, true)?.sets.map((set) => [set.load, set.work])).toEqual([[16, 12], [16, 12]]);
  expect(sets.map((set) => [set.loadValue, set.actualReps])).toEqual([[16, 12], [16, 12]]);
});
