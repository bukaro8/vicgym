import { createHash } from "node:crypto";
import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import { bulkManifestSchema, similarExerciseNames, type BulkPreview, type BulkRecord } from "@/lib/bulk-exercise-package";
import { libraryInputSchema, type LibraryInput } from "@/lib/library-input";
import { LibraryConflict, publishLibraryExerciseInTransaction } from "./exercise-library";

const json = (value: unknown) => JSON.parse(JSON.stringify(value)) as Prisma.InputJsonValue;
/** PostgreSQL JSONB reorders object keys; fingerprints must survive that round trip. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value && typeof value === "object") return Object.fromEntries(Object.entries(value).sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0).map(([key, entry]) => [key, canonical(entry)]));
  return value;
}
const recordHash = (record: BulkRecord) => {
  const { primaryMuscleId: _primary, secondaryMuscleIds: _secondary, equipmentIds: _equipment, ...definition } = record.input;
  void _primary; void _secondary; void _equipment;
  return createHash("sha256").update(JSON.stringify(canonical({ definition, primaryMuscle: record.primaryMuscle,
    secondaryMuscles: [...record.secondaryMuscles].sort(), equipment: [...record.equipment].sort(), image: record.image?.sha256, video: record.video?.sha256 }))).digest("hex");
};
export async function listBulkImports(db: PrismaClient, actor: AuthenticatedUser) {
  assertAdminUser(actor);
  return db.bulkExerciseImport.findMany({ where: { ownerId: actor.id }, orderBy: { createdAt: "desc" }, take: 30, include: { items: { orderBy: { sourceId: "asc" } } }, omit: { manifest: true } });
}
export async function previewBulkImport(db: PrismaClient, actor: AuthenticatedUser, raw: unknown) {
  assertAdminUser(actor);
  const manifest = bulkManifestSchema.parse(raw);
  const packageHash = createHash("sha256").update(JSON.stringify(manifest)).digest("hex");
  const prior = await db.bulkExerciseImport.findUnique({ where: { packageHash }, include: { items: true } });
  if (prior) {
    if (prior.ownerId !== actor.id) throw new LibraryConflict("This package is already registered by another administrator");
    return prior;
  }
  const [exercises, muscles, equipment, sources] = await Promise.all([
    db.exercise.findMany({ include: { requiredEquipment: true, muscles: { include: { muscle: true } }, media: { where: { disabled: false } } } }),
    db.muscle.findMany(), db.equipment.findMany(), db.bulkExerciseSource.findMany({ where: { source: manifest.source } }),
  ]);
  const prepared = manifest.exercises.map((record) => {
    const issues: string[] = [], warnings: string[] = [];
    const existing = record.input.exerciseId ? exercises.find((e) => e.id === record.input.exerciseId) : null;
    const slugMatch = exercises.find((e) => e.slug === record.input.slug);
    if (existing?.deletedAt || existing?.mergedIntoId) issues.push("Exercise was removed or merged; prepare an update for the preferred identity");
    if (record.input.exerciseId && !existing) issues.push("Existing exercise ID not found; identities cannot be remapped automatically");
    if (existing && (existing.slug !== record.input.slug || existing.currentRevisionId !== record.input.baseRevisionId)) issues.push("Existing identity or revision changed since this package was prepared");
    if (!existing && slugMatch) issues.push(`Slug is already used by ${slugMatch.name}; reconcile before importing`);
    const primary = muscles.find((m) => m.slug === record.primaryMuscle);
    const secondary = record.secondaryMuscles.map((slug) => muscles.find((m) => m.slug === slug));
    const required = record.equipment.map((slug) => equipment.find((e) => e.slug === slug));
    if (!primary || secondary.some((m) => !m)) issues.push("Unknown muscle classification");
    if (required.some((e) => !e)) issues.push("Unknown required equipment");
    if (required.some((e) => e && !e.available)) warnings.push("Some required equipment is unavailable; the exercise will retain its equipment requirements");
    const imported = sources.find((s) => s.sourceId === record.sourceId);
    const alreadyApplied = imported?.contentHash === recordHash(record);
    if (imported && !alreadyApplied && record.input.exerciseId !== imported.exerciseId) issues.push("This source was already imported. An updated package must explicitly reference its mapped exercise ID and current revision");
    const input = { ...record.input, primaryMuscleId: primary?.id ?? record.input.primaryMuscleId, secondaryMuscleIds: secondary.flatMap((m) => m ? [m.id] : []), equipmentIds: required.flatMap((e) => e ? [e.id] : []), ...(existing ? { active: existing.active } : {}) };
    const parsed = libraryInputSchema.safeParse(input);
    if (!parsed.success) issues.push(...parsed.error.issues.map((i) => i.message));
    if (existing && (["measurementType", "repMode", "loadTrackingType", "loadEntryMode", "loadMultiplier"] as const).some((key) => String(existing[key]) !== String(input[key]))) issues.push("Measurement conventions differ from the existing exercise");
    const sameEquipment = (ids: string[]) => ids.length === input.equipmentIds.length && ids.every((id) => input.equipmentIds.includes(id));
    const candidates = exercises.filter((e) => e.id !== existing?.id && sameEquipment(e.requiredEquipment.map((r) => r.equipmentId)) && similarExerciseNames(e.name, input.name)).map(({ id, name, slug }) => ({ id, name, slug }));
    const packageDuplicates = manifest.exercises.filter((r) => r.sourceId !== record.sourceId && [...r.equipment].sort().join() === [...record.equipment].sort().join() && similarExerciseNames(r.input.name, input.name));
    if (packageDuplicates.length) warnings.push(`Similar names within package: ${packageDuplicates.map((r) => r.input.slug).join(", ")}`);
    const preview: BulkPreview = { input, issues, warnings, candidates,
      labels: { primaryMuscle: primary?.name ?? record.primaryMuscle, secondaryMuscles: secondary.map((m, i) => m?.name ?? record.secondaryMuscles[i]), equipment: required.map((e, i) => e?.name ?? record.equipment[i]) },
      classification: existing ? "Existing exercise" : candidates.length || packageDuplicates.length ? "Potential duplicate" : "New exercise",
      existingImage: !!existing?.media.some((m) => m.kind === "IMAGE"), existingVideo: !!existing?.media.some((m) => m.kind === "VIDEO"),
      before: existing ? json(existing) as Record<string, unknown> : null,
    };
    return { sourceId: record.sourceId, preview: json(preview), status: alreadyApplied ? "DONE" : issues.length ? "BLOCKED" : "READY", ...(alreadyApplied ? { result: json(imported) } : {}) };
  });
  return db.bulkExerciseImport.create({ data: { name: manifest.name, source: manifest.source, packageHash, ownerId: actor.id, manifest: json(manifest), items: { create: prepared } }, include: { items: true } });
}

async function ownedItem(db: PrismaClient, actor: AuthenticatedUser, itemId: string) {
  assertAdminUser(actor);
  const item = await db.bulkExerciseImportItem.findFirst({ where: { id: itemId, batch: { ownerId: actor.id } }, include: { batch: true } });
  if (!item) throw new LibraryConflict("Import item not found");
  return item;
}
export async function approveBulkItems(db: PrismaClient, actor: AuthenticatedUser, ids: string[], acknowledgeDuplicates: boolean) {
  assertAdminUser(actor);
  return db.$transaction(async (tx) => {
    for (const id of ids) {
      const item = await tx.bulkExerciseImportItem.findFirst({ where: { id, batch: { ownerId: actor.id } } });
      if (!item || !["READY", "FAILED"].includes(item.status)) throw new LibraryConflict("Only validated pending items can be approved");
      const preview = item.preview as unknown as BulkPreview;
      if (preview.issues.length || (preview.classification === "Potential duplicate" && !acknowledgeDuplicates)) throw new LibraryConflict("Review and explicitly acknowledge potential duplicates individually");
      if (preview.classification === "Potential duplicate" && ids.length !== 1) throw new LibraryConflict("Approve potential duplicates individually");
      await tx.bulkExerciseImportItem.update({ where: { id }, data: { approved: true } });
    }
    return { approved: ids.length };
  });
}

/** Staged media survive restarts and are protected from cleanup until publication. */
export async function checkpointBulkAssets(db: PrismaClient, actor: AuthenticatedUser, itemId: string, assets: { imageAssetId?: string; videoAssetId?: string }) {
  assertAdminUser(actor);
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "BulkExerciseImportItem" WHERE id = ${itemId}::uuid FOR UPDATE`;
    const item = await tx.bulkExerciseImportItem.findFirst({ where: { id: itemId, batch: { ownerId: actor.id } } });
    if (!item || !item.approved || item.status === "DONE") throw new LibraryConflict("Item is not approved for upload");
    for (const [key, kind] of [["imageAssetId", "IMAGE"], ["videoAssetId", "VIDEO"]] as const) if (assets[key]) {
      await tx.$queryRaw`SELECT id FROM "CatalogueAsset" WHERE id = ${assets[key]}::uuid FOR UPDATE`;
      if (!await tx.catalogueAsset.findFirst({ where: { id: assets[key], ownerId: actor.id, kind } })) throw new LibraryConflict("Invalid staged media ownership");
    }
    return tx.bulkExerciseImportItem.update({ where: { id: item.id }, data: assets });
  });
}
export async function publishBulkItem(db: PrismaClient, actor: AuthenticatedUser, itemId: string, replaceExistingMedia: boolean) {
  assertAdminUser(actor);
  // Authorise before locking, and record failures only on the caller's own item.
  await ownedItem(db, actor, itemId);
  try {
    return await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "BulkExerciseImportItem" WHERE id = ${itemId}::uuid FOR UPDATE`;
      const item = await tx.bulkExerciseImportItem.findFirstOrThrow({ where: { id: itemId, batch: { ownerId: actor.id } }, include: { batch: true } });
      if (item.status === "DONE") return item.result;
      const preview = item.preview as unknown as BulkPreview;
      if (!item.approved || preview.issues.length || item.status === "BLOCKED") throw new LibraryConflict("Approve a fully validated item before publishing");
      // Serialize across packages and administrators for the same external identity.
      const identity = `${item.batch.source}:${item.sourceId}`;
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${identity}, 0))`;
      const imported = await tx.bulkExerciseSource.findUnique({ where: { source_sourceId: { source: item.batch.source, sourceId: item.sourceId } } });
      const record = (item.batch.manifest as unknown as { exercises: BulkRecord[] }).exercises.find((r) => r.sourceId === item.sourceId)!;
      const contentHash = recordHash(record);
      if (imported?.contentHash === contentHash) {
        await tx.bulkExerciseImportItem.update({ where: { id: item.id }, data: { status: "DONE", result: json(imported), error: null } });
        return imported;
      }
      if (imported && preview.input.exerciseId !== imported.exerciseId) throw new LibraryConflict("Source identity is already mapped to a different exercise");
      const input: LibraryInput = { ...preview.input };
      for (const [kind, field, asset] of [["image", "existingImage", item.imageAssetId], ["video", "existingVideo", item.videoAssetId]] as const) {
        if (record[kind] && (!preview[field] || replaceExistingMedia)) {
          if (!asset) throw new LibraryConflict(`Upload the ${kind} before publishing`);
          input[kind] = { action: "replace", assetId: asset, alt: `${input.name} — ${kind === "image" ? "thumbnail" : "demonstration"}` };
        }
      }
      const result = await publishLibraryExerciseInTransaction(tx, actor, input);
      await tx.bulkExerciseSource.upsert({ where: { source_sourceId: { source: item.batch.source, sourceId: item.sourceId } }, create: { source: item.batch.source, sourceId: item.sourceId, exerciseId: result.exerciseId, revisionId: result.revisionId!, contentHash }, update: { revisionId: result.revisionId!, contentHash, importedAt: new Date() } });
      await tx.bulkExerciseImportItem.update({ where: { id: item.id }, data: { status: "DONE", result: json(result), error: null, attempts: { increment: 1 } } });
      return result;
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 20000 });
  } catch (error) {
    await db.bulkExerciseImportItem.updateMany({ where: { id: itemId, batch: { ownerId: actor.id }, status: { not: "DONE" } }, data: { status: "FAILED", attempts: { increment: 1 }, error: error instanceof LibraryConflict ? error.message : "Publication failed; retry or revalidate the package" } });
    throw error;
  }
}

export async function failBulkItem(db: PrismaClient, actor: AuthenticatedUser, itemId: string, error: string) {
  assertAdminUser(actor);
  return db.bulkExerciseImportItem.updateMany({ where: { id: itemId, batch: { ownerId: actor.id }, approved: true, status: { in: ["READY", "FAILED"] } }, data: { status: "FAILED", error } });
}
