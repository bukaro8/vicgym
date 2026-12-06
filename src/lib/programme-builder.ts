import { z } from "zod";
import type {
  LoadEntryModeValue,
  LoadTrackingTypeValue,
} from "./load-tracking";

const load = z.number().finite().min(0).max(9999).nullable();
export const builderSlotSchema = z
  .object({
    key: z.string().uuid(),
    exerciseId: z.string().uuid(),
    exerciseRevisionId: z.string().uuid().nullable(),
    sets: z.number().int().min(1).max(20),
    measurementType: z.enum(["REPETITIONS", "DURATION"]),
    targetReps: z.number().int().min(1).max(999),
    targetDurationSeconds: z.number().int().min(1).max(86400).nullable(),
    loadTrackingType: z
      .enum(["KILOGRAM", "MACHINE_LEVEL", "BODYWEIGHT", "REPS_ONLY"])
      .nullable(),
    loadEntryMode: z
      .enum(["ADDITIONAL_WEIGHT", "STACK_TOTAL", "TOTAL_LOAD", "PER_DUMBBELL", "BODYWEIGHT", "NONE"])
      .nullable(),
    loadValue: load,
    legacyWeightKg: load,
    restSeconds: z.number().int().min(0).max(3600),
    autoRest: z.boolean(),
    targetRpe: z.number().finite().min(1).max(10).multipleOf(0.5).nullable(),
    progressionTarget: z.string().trim().max(1000),
    coachingNotes: z.string().trim().max(2000),
  })
  .strict();
export const builderDocumentSchema = z
  .object({
    name: z.string().trim().min(1).max(120),
    slug: z
      .string()
      .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      .max(100),
    notes: z.string().trim().max(5000),
    weeklySchedule: z.array(z.string().uuid().nullable()).length(7).nullable(),
    days: z
      .array(
        z
          .object({
            key: z.string().uuid(),
            slug: z
              .string()
              .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
              .max(100),
            name: z.string().trim().min(1).max(100),
            exercises: z.array(builderSlotSchema).max(50),
          })
          .strict(),
      )
      .max(20),
  })
  .strict()
  .superRefine((doc, ctx) => {
    const keys = new Set<string>(),
      slugs = new Set<string>();
    for (const [i, day] of doc.days.entries()) {
      if (keys.has(day.key) || slugs.has(day.slug))
        ctx.addIssue({
          code: "custom",
          path: ["days", i],
          message: "Day identities and slugs must be unique",
        });
      keys.add(day.key);
      slugs.add(day.slug);
      const exercises = new Set<string>(),
        slots = new Set<string>();
      for (const [j, item] of day.exercises.entries()) {
        if (exercises.has(item.exerciseId) || slots.has(item.key))
          ctx.addIssue({
            code: "custom",
            path: ["days", i, "exercises", j],
            message: "An exercise can appear only once per workout day",
          });
        exercises.add(item.exerciseId);
        slots.add(item.key);
        if (
          item.measurementType === "DURATION"
            ? item.targetDurationSeconds === null
            : item.targetDurationSeconds !== null
        )
          ctx.addIssue({
            code: "custom",
            path: ["days", i, "exercises", j],
            message: "Use either a repetition or duration target",
          });
      }
    }
    if (doc.weeklySchedule?.some((key) => key !== null && !keys.has(key)))
      ctx.addIssue({
        code: "custom",
        path: ["weeklySchedule"],
        message: "Schedule refers to a removed day",
      });
  });
export type BuilderDocument = z.infer<typeof builderDocumentSchema>;
export type BuilderSlot = z.infer<typeof builderSlotSchema>;
export type BuilderProfile = {
  id: string;
  revisionId: string | null;
  slug: string;
  name: string;
  aliases: string[];
  active: boolean;
  available: boolean;
  measurementType: "REPETITIONS" | "DURATION";
  defaultTargetReps: number;
  defaultDurationSeconds: number | null;
  defaultRestSeconds: number;
  loadTrackingType: LoadTrackingTypeValue;
  loadEntryMode: LoadEntryModeValue;
  loadMultiplier: number;
  repMode: string;
  muscles: Array<{
    slug: string;
    name: string;
    groupName: string;
    role: string;
  }>;
  equipment: string[];
  imagePath: string | null;
  videoPath: string | null;
};
export const weekdays = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];
export function newBuilderDocument(): BuilderDocument {
  return {
    name: "New training programme",
    slug: `programme-${crypto.randomUUID().slice(0, 8)}`,
    notes: "",
    weeklySchedule: null,
    days: [],
  };
}
export function defaultBuilderSlot(exercise: BuilderProfile): BuilderSlot {
  return {
    key: crypto.randomUUID(),
    exerciseId: exercise.id,
    exerciseRevisionId: exercise.revisionId,
    sets: 3,
    measurementType: exercise.measurementType,
    targetReps: exercise.defaultTargetReps,
    targetDurationSeconds:
      exercise.measurementType === "DURATION"
        ? exercise.defaultDurationSeconds
        : null,
    loadTrackingType: exercise.loadTrackingType,
    loadEntryMode: exercise.loadEntryMode,
    loadValue: null,
    legacyWeightKg: null,
    restSeconds: exercise.defaultRestSeconds,
    autoRest: true,
    targetRpe: null,
    progressionTarget: "",
    coachingNotes: "",
  };
}
export function reorder<T>(items: T[], from: number, to: number): T[] {
  if (
    from < 0 ||
    to < 0 ||
    from >= items.length ||
    to >= items.length ||
    from === to
  )
    return items;
  const next = [...items];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
export function profileForSlot(
  slot: BuilderSlot,
  profiles: Record<string, BuilderProfile>,
  catalogue: BuilderProfile[],
) {
  return (
    (slot.exerciseRevisionId ? profiles[slot.exerciseRevisionId] : undefined) ??
    catalogue.find((e) => e.id === slot.exerciseId)
  );
}
export function analyseProgramme(
  doc: BuilderDocument,
  profiles: Record<string, BuilderProfile>,
  catalogue: BuilderProfile[],
) {
  const frequency = new Map(
    doc.days.map((day) => [
      day.key,
      doc.weeklySchedule
        ? doc.weeklySchedule.filter((k) => k === day.key).length
        : 1,
    ]),
  );
  const muscles = new Map<
    string,
    {
      name: string;
      group: string;
      primarySets: number;
      secondarySets: number;
      kgReps: number;
      durationSeconds: number;
    }
  >();
  const equipment = new Set<string>();
  let unweightedSets = 0;
  let unknownLoadSets = 0;
  const days = doc.days.map((day) => {
    let seconds = 0;
    let kgReps = 0;
    for (const slot of day.exercises) {
      const exercise = profileForSlot(slot, profiles, catalogue);
      if (!exercise) continue;
      const sides = exercise.repMode === "PER_SIDE" ? 2 : 1;
      const work =
        slot.measurementType === "DURATION"
          ? (slot.targetDurationSeconds ?? 0)
          : slot.targetReps * 3;
      seconds +=
        slot.sets * work * sides +
        Math.max(0, slot.sets - 1) * slot.restSeconds +
        60;
      for (const item of exercise.equipment) equipment.add(item);
      const value =
        slot.loadTrackingType === null ? slot.legacyWeightKg : slot.loadValue;
      // Match recorded kg-rep volume conventions; the catalogue multiplier already
      // represents the physical loading/repetition convention. Never count time or levels.
      const volume =
        slot.measurementType === "REPETITIONS" &&
        (slot.loadTrackingType === "KILOGRAM" ||
          slot.loadTrackingType === null) &&
        value !== null
          ? slot.sets *
            slot.targetReps *
            value *
            (slot.loadTrackingType === null ? 1 : exercise.loadMultiplier)
          : 0;
      kgReps += volume;
      const count = frequency.get(day.key) ?? 0;
      if (
        slot.loadTrackingType !== "KILOGRAM" &&
        slot.loadTrackingType !== null
      )
        unweightedSets += slot.sets * count;
      else if (value === null) unknownLoadSets += slot.sets * count;
      for (const muscle of exercise.muscles) {
        const current = muscles.get(muscle.slug) ?? {
          name: muscle.name,
          group: muscle.groupName,
          primarySets: 0,
          secondarySets: 0,
          kgReps: 0,
          durationSeconds: 0,
        };
        if (muscle.role === "PRIMARY") {
          current.primarySets += slot.sets * count;
          current.kgReps += volume * count;
          current.durationSeconds +=
            slot.measurementType === "DURATION"
              ? slot.sets * (slot.targetDurationSeconds ?? 0) * sides * count
              : 0;
        } else current.secondarySets += slot.sets * count;
        muscles.set(muscle.slug, current);
      }
    }
    return {
      key: day.key,
      name: day.name,
      minutes: Math.ceil(seconds / 60),
      kgReps,
      frequency: frequency.get(day.key) ?? 0,
    };
  });
  const totals = [...muscles.values()].sort(
    (a, b) => b.primarySets - a.primarySets || a.name.localeCompare(b.name),
  );
  const warnings: string[] = [];
  if (doc.weeklySchedule && !doc.weeklySchedule.includes(null))
    warnings.push("No recovery day is scheduled this week.");
  for (const day of days)
    if (doc.weeklySchedule && day.frequency === 0)
      warnings.push(`${day.name} is not scheduled this week.`);
  const setsFor = (names: string[]) =>
    [...muscles.entries()]
      .filter(([slug]) => names.includes(slug))
      .reduce((n, [, m]) => n + m.primarySets, 0);
  for (const [a, b, labelA, labelB] of [
    [["chest"], ["lats", "upper-back"], "Chest", "Back"],
    [["quadriceps"], ["hamstrings"], "Quadriceps", "Hamstrings"],
  ] as const) {
    const x = setsFor([...a]),
      y = setsFor([...b]);
    if (
      Math.max(x, y) >= 6 &&
      (Math.min(x, y) === 0 || Math.max(x, y) > Math.min(x, y) * 2)
    )
      warnings.push(
        `${labelA}/${labelB} primary-set coverage differs by more than 2:1. Review the exercise mix and trainee goals.`,
      );
  }
  return {
    basis: doc.weeklySchedule ? "Scheduled week" : "One complete rotation",
    days,
    muscles: totals,
    equipment: [...equipment].sort(),
    warnings,
    unweightedSets,
    unknownLoadSets,
  };
}
