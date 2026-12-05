import { describe, it, expect } from "vitest";
import {
  detectDuplicateExercises,
  sameMeasurement,
  movementClassification,
  type DuplicateExercise,
} from "./catalogue-duplicates";
const base: DuplicateExercise = {
  id: "a",
  slug: "press-a",
  name: "Dumbbell Chest Press",
  currentRevisionId: "r1",
  equipmentTypes: ["DUMBBELL"],
  equipmentSlugs: ["dumbbells"],
  mediaChecksums: [],
  measurementType: "REPETITIONS",
  repMode: "TOTAL",
  loadTrackingType: "KILOGRAM",
  loadEntryMode: "PER_DUMBBELL",
  loadMultiplier: 2,
};
describe("catalogue duplicate evidence", () => {
  it("recognises narrow push-ups without matching the row substring", () => {
    expect(movementClassification({ name: "Narrow Push-Ups" }).pattern).toBe(
      "push-up",
    );
    expect(
      movementClassification({ name: "Kneeled Narrow Push-Ups" }).pattern,
    ).toBe("push-up");
    expect(
      movementClassification({ name: "Barbell Bent Over Rows" }).pattern,
    ).toBe("row");
  });
  it("finds equivalent alternative names with compatible equipment and measurements", () => {
    const pairs = detectDuplicateExercises([
      base,
      { ...base, id: "b", slug: "press-b", name: "DB Chest Presses" },
    ]);
    expect(pairs).toHaveLength(1);
    expect(pairs[0].confidence).toBe("HIGH");
  });
  it("does not classify different push-up variations as equivalent movements", () => {
    const a = {
      ...base,
      name: "Push-up",
      equipmentTypes: [],
      equipmentSlugs: [],
      loadTrackingType: "BODYWEIGHT",
      loadEntryMode: "BODYWEIGHT",
    };
    expect(
      detectDuplicateExercises([
        a,
        { ...a, id: "b", name: "Kneeled Wide Push-Ups" },
      ]),
    ).toEqual([]);
    expect(
      detectDuplicateExercises([a, { ...a, id: "b", name: "Push-Up Burpees" }]),
    ).toEqual([]);
  });
  it("keeps opposite wrist grips separate", () => {
    const a = { ...base, name: "Palms Up Wrist Curls" };
    expect(
      detectDuplicateExercises([
        a,
        { ...a, id: "b", name: "Palms Down Wrist Curls" },
      ]),
    ).toEqual([]);
  });
  it("downgrades shared videos and measurement/equipment conflicts", () => {
    const a = { ...base, mediaChecksums: ["same"] },
      b = {
        ...base,
        id: "b",
        equipmentTypes: ["MACHINE"],
        loadEntryMode: "STACK_TOTAL",
        mediaChecksums: ["same"],
      };
    const pair = detectDuplicateExercises([a, b])[0];
    expect(pair.confidence).toBe("LOW");
    expect(pair.reasons.join()).toContain("Measurement conventions differ");
    expect(sameMeasurement(a, b)).toBe(false);
  });
  it("resurfaces dismissed pairs after publication", () => {
    const b = { ...base, id: "b" };
    const first = detectDuplicateExercises([base, b])[0];
    const next = detectDuplicateExercises([
      base,
      { ...b, currentRevisionId: "r2" },
    ])[0];
    expect(first.pairKey).toBe(next.pairKey);
    expect(first.fingerprint).not.toBe(next.fingerprint);
  });
});
