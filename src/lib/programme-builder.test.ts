import { describe, it, expect } from "vitest";
import {
  builderDocumentSchema,
  defaultBuilderSlot,
  analyseProgramme,
  reorder,
  type BuilderProfile,
  type BuilderDocument,
} from "./programme-builder";
const id = "11111111-1111-4111-8111-111111111111",
  key = "22222222-2222-4222-8222-222222222222";
export const profile: BuilderProfile = {
  id,
  revisionId: id,
  slug: "dumbbell-press",
  name: "Dumbbell press",
  aliases: [],
  active: true,
  available: true,
  measurementType: "REPETITIONS",
  defaultTargetReps: 10,
  defaultDurationSeconds: null,
  defaultRestSeconds: 75,
  loadTrackingType: "KILOGRAM",
  loadEntryMode: "PER_DUMBBELL",
  loadMultiplier: 2,
  repMode: "TOTAL",
  muscles: [
    { slug: "chest", name: "Chest", groupName: "Upper body", role: "PRIMARY" },
    { slug: "triceps", name: "Triceps", groupName: "Arms", role: "SECONDARY" },
  ],
  equipment: ["Dumbbells", "Flat bench"],
  imagePath: null,
  videoPath: null,
};
const doc = (): BuilderDocument => ({
  name: "Programme",
  slug: "programme",
  notes: "",
  weeklySchedule: null,
  days: [
    {
      key,
      slug: "upper",
      name: "Upper",
      exercises: [{ ...defaultBuilderSlot(profile), loadValue: 10 }],
    },
  ],
});
describe("programme builder contracts and analysis", () => {
  it("uses catalogue defaults and preserves per-dumbbell conventions", () => {
    expect(defaultBuilderSlot(profile)).toMatchObject({
      targetReps: 10,
      restSeconds: 75,
      sets: 3,
      loadEntryMode: "PER_DUMBBELL",
      loadValue: null,
      exerciseRevisionId: id,
    });
  });
  it("rejects invalid schedules, repeated identities, incompatible duration and RPE", () => {
    const d = doc();
    expect(
      builderDocumentSchema.safeParse({
        ...d,
        weeklySchedule: [id, null, null, null, null, null, null],
      }).success,
    ).toBe(false);
    expect(
      builderDocumentSchema.safeParse({
        ...d,
        days: [
          {
            ...d.days[0],
            exercises: [
              d.days[0].exercises[0],
              { ...d.days[0].exercises[0], key: crypto.randomUUID() },
            ],
          },
        ],
      }).success,
    ).toBe(false);
    for (const slot of [
      { ...d.days[0].exercises[0], targetRpe: 10.5 },
      { ...d.days[0].exercises[0], targetRpe: 8.1 },
      {
        ...d.days[0].exercises[0],
        measurementType: "DURATION",
        targetDurationSeconds: null,
      },
    ])
      expect(
        builderDocumentSchema.safeParse({
          ...d,
          days: [{ ...d.days[0], exercises: [slot] }],
        }).success,
      ).toBe(false);
  });
  it("keeps primary and secondary sets distinct and weights weekly frequency", () => {
    const d = doc();
    d.weeklySchedule = [key, null, key, null, null, null, null];
    const a = analyseProgramme(d, { [id]: profile }, [profile]);
    expect(a.muscles.find((m) => m.name === "Chest")).toMatchObject({
      primarySets: 6,
      secondarySets: 0,
      kgReps: 1200,
    });
    expect(a.muscles.find((m) => m.name === "Triceps")).toMatchObject({
      primarySets: 0,
      secondarySets: 6,
      kgReps: 0,
    });
    expect(a.days[0]).toMatchObject({ minutes: 5, kgReps: 600, frequency: 2 });
    expect(a.equipment).toEqual(["Dumbbells", "Flat bench"]);
  });
  it("does not count duration or machine levels as kilogram volume", () => {
    for (const p of [
      {
        ...profile,
        measurementType: "DURATION" as const,
        defaultDurationSeconds: 30,
      },
      {
        ...profile,
        loadTrackingType: "MACHINE_LEVEL" as const,
        loadEntryMode: "STACK_TOTAL" as const,
      },
    ]) {
      const d = doc();
      d.days[0].exercises = [{ ...defaultBuilderSlot(p), loadValue: 10 }];
      expect(analyseProgramme(d, { [id]: p }, [p]).days[0].kgReps).toBe(0);
    }
  });
  it("uses pinned muscle classifications rather than the edited catalogue", () => {
    const d = doc(),
      edited = {
        ...profile,
        muscles: [
          {
            slug: "glutes",
            name: "Glutes",
            groupName: "Hips",
            role: "PRIMARY",
          },
        ],
      };
    expect(
      analyseProgramme(d, { [id]: profile }, [edited]).muscles.map(
        (m) => m.name,
      ),
    ).toContain("Chest");
    expect(
      analyseProgramme(d, { [id]: profile }, [edited]).muscles.map(
        (m) => m.name,
      ),
    ).not.toContain("Glutes");
  });
  it("reorders without mutating input or losing prescriptions", () => {
    const a = [
      { id: 1, sets: 3 },
      { id: 2, sets: 4 },
      { id: 3, sets: 5 },
    ];
    expect(reorder(a, 0, 2).map((e) => e.id)).toEqual([2, 3, 1]);
    expect(a[0].sets).toBe(3);
    expect(reorder(a, 0, -1)).toBe(a);
  });
});
