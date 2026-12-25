import { expect, it } from "vitest";
import { adaptiveSetTarget, recommendProgression, workingSetBaseline } from "./progression";
import { readTrainingSettings, type SetObservation } from "./training-config";
import type { TrainingExposure } from "./training-performance";

const input = {
  asOf: "2026-12-18T12:00:00Z",
  restSeconds: 90,
  plannedSets: 2,
  objective: "HYPERTROPHY" as const,
  loadType: "KILOGRAM",
  measurement: "REPETITIONS",
};
const config = {
  exerciseId: "press",
  revisionId: "pin",
  minReps: 8,
  maxReps: 12,
  pattern: "STRAIGHT" as const,
  loads: [12, 14, 16, 18],
};
const settings = readTrainingSettings({});
const observed: SetObservation = {
  kind: "WORKING",
  rir: 2,
  discomfort: "NONE",
};
function history(
  load = 16,
  work = 12,
  observation: SetObservation | null = observed,
): TrainingExposure[] {
  return ["2026-12-15", "2026-12-14", "2026-12-12", "2026-12-10"].map(
    (date, i) => ({
      date: date + "T10:00:00Z",
      position: i + 1,
      plannedSets: 2,
      sets: [1, 2].map((number) => ({
        number,
        load,
        work,
        target: 10,
        observation,
        effort: "MODERATE",
      })),
    }),
  );
}
const evaluate = (h: TrainingExposure[], c = config) =>
  recommendProgression(h, c, settings, input);

it("keeps a demonstrated working resistance and individual rep targets through a hard final set", () => {
  const latest: TrainingExposure = {
    date: input.asOf,
    sets: [
      { number: 1, load: 18, work: 10, effort: "MODERATE" },
      { number: 2, load: 18, work: 9, effort: "MODERATE" },
      { number: 3, load: 18, work: 8, effort: "HARD" },
    ],
  };
  const plan = { plannedLoad: 16, target: 12, allowedLoads: [16, 18] };
  expect([1, 2, 3].map((n) => workingSetBaseline(latest, n, plan))).toEqual([
    { load: 18, target: 10 }, { load: 18, target: 9 }, { load: 18, target: 8 },
  ]);
  expect(workingSetBaseline(latest, 3, { ...plan, blocked: true })).toEqual({ load: 16, target: 12 });
  expect(workingSetBaseline(latest, 3, { ...plan, allowedLoads: [16] })).toEqual({ load: 16, target: 8 });
  const unrated = { ...latest, sets: latest.sets.map((set) => ({ ...set, effort: null })) };
  expect(workingSetBaseline(unrated, 1, plan)).toEqual({ load: 18, target: 10 });
});

it("holds weight increases without stopping double progression at the same resistance", () => {
  expect(recommendProgression(history(), config, settings, { ...input, holdWeight: true }).sets[0])
    .toMatchObject({ category: "maintain", load: 16, work: 12 });
  expect(recommendProgression(history(16, 11), config, settings, { ...input, holdWeight: true }).sets[0])
    .toMatchObject({ category: "reps", load: 16, work: 12 });
});

it("advances reps first and permits two complete, recorded Moderate exposures at the upper target", () => {
  expect(evaluate(history(16, 10, null)).sets[0]).toMatchObject({ category: "reps", work: 11 });
  expect(evaluate(history(16, 12, null).slice(0, 2)).sets[0]).toMatchObject({ category: "weight", load: 18 });
  const unrated = history(16, 12, null).map((exposure) => ({
    ...exposure, sets: exposure.sets.map((set) => ({ ...set, effort: null })),
  }));
  expect(evaluate(unrated).sets[0]).toMatchObject({ category: "maintain", load: 16 });
});

it("ignores empty and excluded workouts and uses three comparable exposures across exercise positions", () => {
  const rows = history();
  const result = evaluate([
    { date: "2026-12-16T12:00:00Z", sets: [] },
    ...rows.slice(0, 3),
  ]);
  expect(result.exposures).toBe(3);
  expect(result.sets).toMatchObject([
    { category: "weight", load: 18, work: 8 },
    { category: "weight", load: 18, work: 8 },
  ]);
  expect(evaluate(rows.slice(0, 1)).sets[0]).toMatchObject({
    category: "insufficient",
    applicable: false,
  });
});

it("uses target reps, ordered effort and completed working sets", () => {
  expect(evaluate(history(16, 11)).sets[0]).toMatchObject({
    category: "reps",
    load: 16,
    work: 12,
  });
  const noTarget = history().map((e) => ({
    ...e,
    sets: e.sets.map((s) => ({ ...s, target: 13 })),
  }));
  expect(evaluate(noTarget).sets[0].category).toBe("maintain");
  const partial = history().map((e) => ({ ...e, sets: e.sets.slice(0, 1) }));
  expect(evaluate(partial).sets[0].category).toBe("maintain");
  const incompleteEffort = history(16, 12, null).map((e, i) => ({
    ...e,
    sets: e.sets.map((s) => ({
      ...s,
      effort: i === 1 ? null : ("EASY" as const),
    })),
  }));
  expect(evaluate(incompleteEffort).sets[0].category).toBe("maintain");
});

it("uses only confirmed native resistance settings with a kilogram step ceiling", () => {
  expect(evaluate(history(18)).sets[0]).toMatchObject({
    load: 18,
    category: "maintain",
  });
  expect(evaluate(history(), { ...config, loads: [16, 30] }).sets[0].load).toBe(
    16,
  );
  expect(
    recommendProgression(history(), undefined, settings, input).sets[0],
  ).toMatchObject({ category: "maintain", load: 16 });
  const machine = recommendProgression(
    history(),
    { ...config, loads: [16, 16.5, 17] },
    settings,
    { ...input, loadType: "MACHINE_LEVEL" },
  );
  expect(machine.sets[0]).toMatchObject({ load: 17, category: "weight" });
  expect(
    recommendProgression(history(16, 40), config, settings, {
      ...input,
      measurement: "DURATION",
    }).sets[0].category,
  ).toBe("maintain");
});

it("holds progression during discomfort or restrictions and considers reducing repeated hard misses", () => {
  expect(
    evaluate(history(16, 12, { ...observed, discomfort: "JOINT" })).sets[0]
      .applicable,
  ).toBe(false);
  expect(
    recommendProgression(history(), config, settings, {
      ...input,
      restriction: "Restricted exercise",
    }).sets[0].applicable,
  ).toBe(false);
  expect(
    evaluate(history(16, 7, { ...observed, rir: 0 })).sets[0],
  ).toMatchObject({ category: "reduce", load: 14, work: 7 });
});

it("suggests rest based on repeated high-effort drop-offs after a short completed rest timer", () => {
  const rows = history(16, 12, null).map((e) => ({
    ...e,
    sets: e.sets.map((s, i) => ({
      ...s,
      restSeconds: i === 0 ? 75 : undefined,
      work: i === 0 ? 12 : 10,
      effort: "HARD" as const,
    })),
  }));
  expect(evaluate(rows)).toMatchObject({ rest: 120, category: "rest" });
});

it("carries all three unrated 18 kg × 12 sets over a 16 kg × 10 prescription during a weight hold", () => {
  const logged = history(18, 12, null).map((exposure) => ({
    ...exposure, plannedSets: 3,
    sets: [1, 2, 3].map((number) => ({ number, load: 18, work: 12, effort: null })),
  }));
  const outcome = recommendProgression(logged, undefined, settings, {
    ...input, plannedSets: 3, holdWeight: true, reviewRestriction: true,
  });
  const targets = [1, 2, 3].map((number) => adaptiveSetTarget(outcome, number, { plannedLoad: 16, target: 10 }));
  expect(targets).toEqual(Array(3).fill({ load: 18, target: 12 }));
  expect(outcome).toMatchObject({ exposures: 3 });
  expect(outcome.reviewReason).toMatch(/recorded limitations/);
  expect(outcome.recoveryReason).toBeNull();
  expect(outcome.baselineBlocked).toBeUndefined();
});

it("advances individual repetition targets without changing resistance or the programme", () => {
  const logged = history(18, 12).map((exposure) => ({
    ...exposure, plannedSets: 3,
    sets: [11, 9, 8].map((work, index) => ({
      number: index + 1, load: 18, work, effort: index === 2 ? "HARD" as const : "MODERATE" as const,
    })),
  }));
  const result = recommendProgression(logged, undefined, settings, { ...input, plannedSets: 3, holdWeight: true });
  const plan = { plannedLoad: 16, target: 10 };
  expect([1, 2, 3].map((number) => adaptiveSetTarget(result, number, plan)))
    .toEqual([{ load: 18, target: 12 }, { load: 18, target: 10 }, { load: 18, target: 8 }]);
  expect(plan).toEqual({ plannedLoad: 16, target: 10 });
});

it("takes a 12/10/8 Easy, Moderate, Hard session as a working baseline, without regressing or increasing load", () => {
  const logged = history(18, 12, null).slice(0, 1).map((exposure) => ({
    ...exposure, plannedSets: 3,
    sets: [12, 10, 8].map((work, index) => ({
      number: index + 1, load: 18, work, target: work, effort: (["EASY", "MODERATE", "HARD"] as const)[index],
    })),
  }));
  const outcome = recommendProgression(logged, config, settings, { ...input, plannedSets: 3 });
  expect(outcome.rest).toBeNull();
  expect(outcome.sets.some((set) => set.category === "weight" || set.category === "reduce")).toBe(false);
  expect([1, 2, 3].map((n) => adaptiveSetTarget(outcome, n, { plannedLoad: 16, target: 10 }).target)).toEqual([12, 10, 8]);
});

it("uses optional descending reps during calibration and keeps the configured two or three exposure threshold", () => {
  const threeRequired = { ...settings, loadIncreaseExposures: 3 };
  expect(recommendProgression(history().slice(0, 2), config, threeRequired, input).sets[0].category).toBe("insufficient");
  const calibration = recommendProgression([], { ...config, repPattern: "DESCENDING" }, settings, { ...input, plannedSets: 3 });
  expect([1, 2, 3].map((n) => adaptiveSetTarget(calibration, n, { plannedLoad: 16, target: 12 }).target)).toEqual([12, 10, 8]);
});

it("keeps a structured restriction local to the exercise and preserves native loads and time targets", () => {
  const held = recommendProgression(history(), config, settings, { ...input, restriction: "Exercise excluded" });
  expect(held.sets.every((set) => !set.applicable)).toBe(true);
  expect(evaluate(history()).sets[0].category).toBe("weight");
  const mixed = history().map((exposure) => ({
    ...exposure, sets: exposure.sets.map((set, i) => ({ ...set, load: i ? 14 : 16 })),
  }));
  const retained = recommendProgression(mixed, config, settings, { ...input, holdWeight: true });
  expect([1, 2].map((n) => adaptiveSetTarget(retained, n, { plannedLoad: 12, target: 10 }).load)).toEqual([16, 14]);
  const noLoad = history().map((exposure) => ({ ...exposure, sets: exposure.sets.map((set) => ({ ...set, load: null, target: 20, work: 35 })) }));
  const timed = recommendProgression(noLoad, undefined, settings, { ...input, measurement: "DURATION", loadType: "BODYWEIGHT" });
  expect(adaptiveSetTarget(timed, 1, { plannedLoad: null, target: 20 })).toEqual({ load: null, target: 35 });
});
