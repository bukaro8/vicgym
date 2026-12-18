import { expect, it } from "vitest";
import {
  analyseTraining,
  compareTraining,
  trainingTrend,
  type RecordedSet,
} from "./training-performance";

const set = (
  load: number | null,
  work: number,
  effort: RecordedSet["effort"] = null,
): RecordedSet => ({ number: 1, load, work, effort });
it("compares only the work and effort attached to the same recorded set", () => {
  expect(compareTraining(set(9, 10), set(8, 10))).toBe("Increased resistance");
  expect(compareTraining(set(8, 12), set(8, 10))).toBe(
    "More work at the same resistance",
  );
  expect(compareTraining(set(8, 12, "MODERATE"), set(8, 10, "MODERATE"))).toBe(
    "Improved at similar effort",
  );
  expect(compareTraining(set(8, 7), set(8, 10))).toBe("Reduced performance");
  expect(compareTraining(set(9, 6), set(8, 10))).toBe(
    "Insufficient comparable data",
  );
  expect(compareTraining(set(null, 45), set(null, 30))).toBe(
    "More work at the same resistance",
  );
});
it("skips empty exposures, preserves native selector units and ignores set count when comparing performance", () => {
  const insights = analyseTraining(
    [
      { date: "2026-12-16", sets: [] },
      { date: "2026-12-12", sets: [set(12, 8)] },
      { date: "2026-11-12", sets: [set(12, 8), set(12, 6), set(11, 10)] },
      { date: "2026-10-09", sets: [set(11, 8)] },
    ],
    "2026-12-18",
  );
  expect(insights.comparison).toBe("Stable performance");
  expect(insights.workingRun).toEqual({ sessions: 2, since: "2026-11-12" });
  expect(insights.record?.load).toBe(12);
  expect(
    [4, 8, 12].map(
      (weeks) => trainingTrend(insights, weeks as 4 | 8 | 12).length,
    ),
  ).toEqual([1, 2, 3]);
});
