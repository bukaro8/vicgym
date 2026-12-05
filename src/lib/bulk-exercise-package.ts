import { z } from "zod";
import { libraryInputSchema } from "./library-input";

export const MAX_PACKAGE_BYTES = 512 * 1024 * 1024;
export const MAX_MANIFEST_BYTES = 2 * 1024 * 1024;
export const packagePath = z.string().min(1).max(220).regex(/^[a-zA-Z0-9_-]+(?:\/[a-zA-Z0-9_.-]+)+$/).refine((p) => !p.split("/").some((s) => s === "." || s === ".."));
const mediaSchema = z.object({
  path: packagePath, sha256: z.string().regex(/^[a-f0-9]{64}$/), bytes: z.number().int().positive().max(100_000_000),
}).strict();
export const bulkRecordSchema = z.object({
  sourceId: z.string().regex(/^[a-zA-Z0-9_-]{1,150}$/), sourceUrl: z.string().url().max(500),
  input: libraryInputSchema,
  primaryMuscle: z.string().max(100), secondaryMuscles: z.array(z.string().max(100)).max(30), equipment: z.array(z.string().max(100)).max(30),
  image: mediaSchema.optional(), video: mediaSchema.optional(),
}).strict().superRefine((record, ctx) => {
  if (record.input.duplicateFromId || record.input.image.action !== "keep" || record.input.video.action !== "keep") ctx.addIssue({ code: "custom", message: "Packages cannot reference staged assets or duplicate exercises" });
  if (record.image && (!/\.(jpg|jpeg|webp|png)$/i.test(record.image.path) || record.image.bytes > 10_000_000)) ctx.addIssue({ code: "custom", message: "Invalid image file" });
  if (record.video && !/\.mp4$/i.test(record.video.path)) ctx.addIssue({ code: "custom", message: "Invalid video file" });
});
export const bulkManifestSchema = z.object({
  format: z.literal("vicgym-exercises-v1"), name: z.string().trim().min(1).max(150),
  source: z.string().regex(/^[a-z0-9-]{1,80}$/), exercises: z.array(bulkRecordSchema).min(1).max(500),
}).strict().superRefine((manifest, ctx) => {
  for (const key of ["sourceId"] as const) if (new Set(manifest.exercises.map((r) => r[key])).size !== manifest.exercises.length) ctx.addIssue({ code: "custom", message: "Duplicate source identity" });
  if (new Set(manifest.exercises.map((r) => r.input.slug)).size !== manifest.exercises.length) ctx.addIssue({ code: "custom", message: "Duplicate exercise slug in package" });
  const files = new Map<string, string>();
  for (const r of manifest.exercises) for (const media of [r.image, r.video]) if (media) {
    const fingerprint = `${media.sha256}:${media.bytes}`;
    if (files.has(media.path) && files.get(media.path) !== fingerprint) ctx.addIssue({ code: "custom", message: "Conflicting media associations" });
    files.set(media.path, fingerprint);
  }
});
export type BulkManifest = z.infer<typeof bulkManifestSchema>;
export type BulkRecord = z.infer<typeof bulkRecordSchema>;
export type BulkPreview = {
  input: z.infer<typeof libraryInputSchema>; issues: string[]; warnings: string[];
  classification: "Existing exercise" | "New exercise" | "Potential duplicate";
  candidates: Array<{ id: string; name: string; slug: string }>;
  existingImage: boolean; existingVideo: boolean;
  before: Record<string, unknown> | null;
  labels?: { primaryMuscle: string; secondaryMuscles: string[]; equipment: string[] };
};
export type BulkItem = { id: string; sourceId: string; status: string; approved: boolean; preview: BulkPreview; imageAssetId: string | null; videoAssetId: string | null; error: string | null; result: unknown };
export type BulkBatch = { id: string; name: string; packageHash: string; createdAt: string; items: BulkItem[] };

/** Ignore punctuation/plurals, but retain equipment, position and variation words. */
export function exerciseNameKey(name: string) {
  return name.toLowerCase().replace(/\b(db|bb)\b/g, (s) => s === "db" ? "dumbbell" : "barbell")
    .replace(/[^a-z0-9]+/g, " ").trim().split(/\s+/).map((s) => /sses$/.test(s) ? s.slice(0, -2) : /ies$/.test(s) ? s.slice(0, -3) + "y" : /s$/.test(s) && !/ss$/.test(s) ? s.slice(0, -1) : s).sort().join(" ");
}

export function similarExerciseNames(a: string, b: string) {
  const left = new Set(exerciseNameKey(a).split(" ")), right = new Set(exerciseNameKey(b).split(" "));
  const common = [...left].filter((word) => right.has(word)).length;
  return common / new Set([...left, ...right]).size >= 0.8;
}
