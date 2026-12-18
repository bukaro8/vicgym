import { expect, it } from "vitest";
import { recommendProgression } from "./progression";
import { readTrainingSettings, type SetObservation } from "./training-config";
import type { TrainingExposure } from "./training-performance";

const input = {
  asOf: "2026-12-18T12:00:00Z",
  position: 1,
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
const observed: SetObservation = {
  kind: "WORKING",
  rir: 2,
  discomfort: "NONE",
};
const settings = readTrainingSettings({});
function history(
  load = 16,
  work = 12,
  observation: SetObservation | null = observed,
): TrainingExposure[] {
  return ["2026-12-15T10:00:00Z", "2026-12-12T10:00:00Z"].map((date) => ({
    date,
    position: 1,
    sets: [1, 2].map((number) => ({
      number,
      load,
      work,
      observation,
      effort: "MODERATE",
    })),
  }));
}
it("replays double progression using confirmed native steps and caps", () => {
  expect(
    recommendProgression(history(16, 11), config, settings, input).sets,
  ).toMatchObject([
    { load: 16, work: 12 },
    { load: 16, work: 12 },
  ]);
  expect(
    recommendProgression(history(), config, settings, input).sets,
  ).toMatchObject([
    { load: 18, work: 8 },
    { load: 18, work: 8 },
  ]);
  expect(
    recommendProgression(history(18), config, settings, input).sets.every(
      (s) => s.load === 18,
    ),
  ).toBe(true);
  expect(
    recommendProgression(history(), undefined, settings, input).sets.every(
      (s) => !s.applicable,
    ),
  ).toBe(true);
  expect(
    recommendProgression(
      history(14, 7, { ...observed, rir: 0 }),
      config,
      settings,
      input,
    ).sets[0],
  ).toMatchObject({ load: 12, decision: "Reduce" });
});
it.each([
  null,
  { ...observed, rir: null },
  { ...observed, discomfort: null },
] as const)(
  "holds when legacy or unknown evidence is present (%j)",
  (observation) => {
    expect(
      recommendProgression(
        history(16, 12, observation),
        config,
        settings,
        input,
      ).sets.every((s) => s.load === 16),
    ).toBe(true);
  },
);
it("withholds increases for discomfort, deload, training breaks, and changed position or workload", () => {
  expect(
    recommendProgression(
      history(16, 12, { ...observed, discomfort: "JOINT" }),
      config,
      settings,
      input,
    ).sets.every((s) => !s.applicable),
  ).toBe(true);
  expect(
    recommendProgression(
      history(16, 12, { ...observed, deload: true }),
      config,
      settings,
      input,
    ).sets,
  ).toEqual([]);
  expect(
    recommendProgression(history(), config, settings, {
      ...input,
      asOf: "2027-02-01T12:00:00Z",
    }).sets.every((s) => !s.applicable),
  ).toBe(true);
  expect(
    recommendProgression(history(), config, settings, { ...input, position: 2 })
      .sets,
  ).toEqual([]);
  expect(
    recommendProgression(
      history().map((e) => ({ ...e, precedingSets: 4 })),
      config,
      settings,
      { ...input, precedingSets: 2 },
    ).sets,
  ).toEqual([]);
});
it("keeps warm-ups out and never estimates 1RM from a selector or timed set", () => {
  const hard = history(16, 8, { ...observed, rir: 0 });
  expect(recommendProgression(hard, config, settings, input).estimate).toBe(
    20.3,
  );
  expect(
    recommendProgression(hard, config, settings, {
      ...input,
      loadType: "MACHINE_LEVEL",
    }).estimate,
  ).toBeNull();
  expect(
    recommendProgression(hard, config, settings, {
      ...input,
      measurement: "DURATION",
    }).estimate,
  ).toBeNull();
  expect(
    recommendProgression(
      history(16, 12, { ...observed, kind: "WARMUP" }),
      config,
      settings,
      input,
    ).sets,
  ).toEqual([]);
});
it.each([
  ["STRENGTH", 4, 6],
  ["HYPERTROPHY", 8, 12],
  ["GENERAL", 8, 15],
] as const)(
  "uses editable starting defaults for %s",
  (objective, minimum, maximum) => {
    expect(
      recommendProgression(history(), undefined, settings, {
        ...input,
        objective,
      }),
    ).toMatchObject({ minimum, maximum });
    expect(
      recommendProgression(history(), config, settings, {
        ...input,
        objective,
      }),
    ).toMatchObject({ minimum: 8, maximum: 12 });
  },
);
it("maintains set count and stays below independently justified resistance for pyramid shapes", () => {
  const mixed = history(16, 10, null).map((e) => ({
    ...e,
    sets: e.sets.map((s, i) => ({ ...s, load: i === 0 ? 16 : 14 })),
  }));
  expect(
    recommendProgression(
      mixed,
      { ...config, pattern: "PYRAMID" },
      settings,
      input,
    ).sets.map((s) => s.load),
  ).toEqual([14, 14]);
  expect(
    recommendProgression(
      mixed,
      { ...config, pattern: "REVERSE_PYRAMID" },
      settings,
      input,
    ).sets.map((s) => s.load),
  ).toEqual([16, 14]);
});

it("withholds an oversized confirmed kilogram jump while keeping ordinal selector levels native", () => {
  const coarse = { ...config, loads: [16, 30] };
  expect(
    recommendProgression(history(), coarse, settings, input).sets[0].load,
  ).toBe(16);
  expect(
    recommendProgression(history(), coarse, settings, {
      ...input,
      loadType: "MACHINE_LEVEL",
    }).sets[0].load,
  ).toBe(30);
});
