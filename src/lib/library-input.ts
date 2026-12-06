import { z } from "zod";

export const mediaChoiceSchema = z.union([
  z.object({ action: z.literal("keep") }),
  z.object({ action: z.literal("remove") }),
  z.object({ action: z.literal("replace"), assetId: z.string().uuid(), alt: z.string().trim().min(1).max(250) }),
]);

export const libraryInputSchema = z.object({
  exerciseId: z.string().uuid().optional(),
  duplicateFromId: z.string().uuid().optional(),
  baseRevisionId: z.string().uuid().nullable(),
  slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
  name: z.string().trim().min(1).max(120),
  aliases: z.array(z.string().trim().min(1).max(120)).max(50).optional(),
  movementPattern: z.string().trim().max(100).optional(),
  variationTags: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  active: z.boolean(),
  instructions: z.string().trim().max(5000),
  techniqueGuidance: z.string().trim().max(5000),
  measurementType: z.enum(["REPETITIONS", "DURATION"]).default("REPETITIONS"),
  defaultDurationSeconds: z.number().int().min(1).max(86400).nullable().default(null),
  defaultTargetReps: z.number().int().min(1).max(1000),
  defaultRestSeconds: z.number().int().min(0).max(3600),
  primaryMuscleId: z.string().uuid(),
  secondaryMuscleIds: z.array(z.string().uuid()).max(30),
  equipmentIds: z.array(z.string().uuid()).max(30),
  repMode: z.enum(["TOTAL", "PER_SIDE"]),
  loadTrackingType: z.enum(["KILOGRAM", "MACHINE_LEVEL", "BODYWEIGHT", "REPS_ONLY"]),
  loadEntryMode: z.enum(["ADDITIONAL_WEIGHT", "STACK_TOTAL", "TOTAL_LOAD", "PER_DUMBBELL", "BODYWEIGHT", "NONE"]),
  loadMultiplier: z.number().finite().positive().max(10),
  techniqueUrl: z.string().trim().max(500),
  image: mediaChoiceSchema,
  video: mediaChoiceSchema,
}).strict().superRefine((input, ctx) => {
  if ((input.measurementType === "DURATION") !== (input.defaultDurationSeconds !== null)) ctx.addIssue({ code: "custom", message: "Duration exercises require default seconds; repetition exercises must leave seconds empty", path: ["defaultDurationSeconds"] });
  const allowed = {
    KILOGRAM: ["ADDITIONAL_WEIGHT", "TOTAL_LOAD", "PER_DUMBBELL", "STACK_TOTAL"],
    MACHINE_LEVEL: ["STACK_TOTAL"],
    BODYWEIGHT: ["BODYWEIGHT"],
    REPS_ONLY: ["NONE"],
  };
  if (!allowed[input.loadTrackingType].includes(input.loadEntryMode)) ctx.addIssue({ code: "custom", message: "Choose a compatible load-entry mode", path: ["loadEntryMode"] });
  if (input.secondaryMuscleIds.includes(input.primaryMuscleId)) ctx.addIssue({ code: "custom", message: "Primary muscle cannot also be secondary", path: ["secondaryMuscleIds"] });
  for (const key of ["secondaryMuscleIds", "equipmentIds"] as const) {
    if (new Set(input[key]).size !== input[key].length) ctx.addIssue({ code: "custom", message: "Duplicate selection", path: [key] });
  }
  if (input.techniqueUrl && !youtubeTutorialUrl(input.techniqueUrl)) ctx.addIssue({ code: "custom", message: "Use a valid YouTube video URL", path: ["techniqueUrl"] });
  if (!input.exerciseId && input.baseRevisionId) ctx.addIssue({ code: "custom", message: "New exercises cannot have a base revision" });
});

export type LibraryInput = z.infer<typeof libraryInputSchema>;
export type MediaChoice = z.infer<typeof mediaChoiceSchema>;

export function youtubeTutorialUrl(value: string) {
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
    const host = url.hostname.toLowerCase();
    const id = host === "youtu.be" ? url.pathname.slice(1) :
      ["youtube.com", "www.youtube.com", "m.youtube.com"].includes(host) ?
        url.pathname === "/watch" ? url.searchParams.get("v") : /^\/(shorts|embed)\//.test(url.pathname) ? url.pathname.split("/")[2] : null : null;
    return id && /^[\w-]{11}$/.test(id) ? `https://www.youtube.com/watch?v=${id}` : null;
  } catch { return null; }
}
