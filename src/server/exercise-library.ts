import { Prisma, type PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import { libraryInputSchema, youtubeTutorialUrl, type LibraryInput, type MediaChoice } from "@/lib/library-input";
import { publishExerciseRevision } from "@/server/catalogue-revisions";

export class LibraryConflict extends Error {}

/** Preview performs the same semantic validation as publish without writing editorial data. */
async function validateInput(tx: Prisma.TransactionClient, actor: AuthenticatedUser, input: LibraryInput) {
  if (input.exerciseId && input.duplicateFromId) throw new LibraryConflict("Duplicate into a new exercise");
  if (input.duplicateFromId && !await tx.exercise.findUnique({ where: { id: input.duplicateFromId } })) throw new LibraryConflict("Source exercise no longer exists");
  const existing = input.exerciseId ? await tx.exercise.findUnique({ where: { id: input.exerciseId } }) : null;
  if (input.exerciseId && !existing) throw new LibraryConflict("Exercise no longer exists");
  if (existing?.deletedAt || existing?.mergedIntoId) throw new LibraryConflict("This identity was removed or merged; edit the preferred exercise instead");
  if (existing && (existing.slug !== input.slug || existing.currentRevisionId !== input.baseRevisionId)) throw new LibraryConflict("Exercise changed. Reload before publishing. Existing slugs cannot be changed.");
  if (!existing && await tx.exercise.findUnique({ where: { slug: input.slug } })) throw new LibraryConflict("This slug already exists");
  const muscleIds = [input.primaryMuscleId, ...input.secondaryMuscleIds];
  if (await tx.muscle.count({ where: { id: { in: muscleIds } } }) !== muscleIds.length) throw new LibraryConflict("A selected muscle no longer exists");
  if (await tx.equipment.count({ where: { id: { in: input.equipmentIds } } }) !== input.equipmentIds.length) throw new LibraryConflict("Selected equipment no longer exists");
  for (const [kind, choice] of [["IMAGE", input.image], ["VIDEO", input.video]] as const) {
    if (choice.action !== "replace") continue;
    const asset = await tx.catalogueAsset.findFirst({ where: { id: choice.assetId, ownerId: actor.id, kind } });
    if (!asset) throw new LibraryConflict("Upload not found or belongs to another administrator");
  }
  // Published identities may already exist in an offline catalogue, even before the first server log.
  if (existing && ((existing.measurementType ?? "REPETITIONS") !== input.measurementType || existing.loadTrackingType !== input.loadTrackingType || existing.loadEntryMode !== input.loadEntryMode ||
    Number(existing.loadMultiplier) !== input.loadMultiplier || existing.repMode !== input.repMode)) {
    const used = await tx.workoutExercise.count({ where: { exerciseId: existing.id } }) + await tx.exerciseSession.count({ where: { exerciseId: existing.id } });
    if (existing.currentRevisionId || used) throw new LibraryConflict("This exercise has been published or used. Duplicate it to change load or rep semantics.");
  }
  return existing;
}

async function applyMedia(tx: Prisma.TransactionClient, exerciseId: string, kind: "IMAGE" | "VIDEO", choice: MediaChoice, actorId: string) {
  if (choice.action === "keep") return;
  // Keep historical provider records and bytes, but remove them from the current display.
  await tx.exerciseMedia.updateMany({ where: { exerciseId, kind }, data: { disabled: true } });
  if (choice.action === "remove") return;
  const asset = await tx.catalogueAsset.findFirstOrThrow({ where: { id: choice.assetId, ownerId: actorId, kind } });
  await tx.exerciseMedia.upsert({
    where: { exerciseId_provider_externalId_kind: { exerciseId, provider: "vicgym-upload", externalId: asset.id, kind } },
    update: { disabled: false, altText: choice.alt, role: "PRIMARY" },
    create: {
    exerciseId, kind, role: "PRIMARY", storagePath: asset.storagePath, sourceFilename: asset.sourceFilename,
    altText: choice.alt, provider: "vicgym-upload", externalId: asset.id,
    sourceUrl: kind === "VIDEO" ? asset.storagePath : null, attribution: "Administrator supplied exercise media.",
  } });
}

export async function previewLibraryExercise(db: PrismaClient, actor: AuthenticatedUser, raw: unknown) {
  assertAdminUser(actor);
  const input = libraryInputSchema.parse(raw);
  return db.$transaction(async (tx) => {
    const before = await validateInput(tx, actor, input);
    const [muscles, equipment] = await Promise.all([
      tx.muscle.findMany({ where: { id: { in: [input.primaryMuscleId, ...input.secondaryMuscleIds] } } }),
      tx.equipment.findMany({ where: { id: { in: input.equipmentIds } } }),
    ]);
    return { before, input, muscles, equipment };
  });
}

export async function publishLibraryExercise(db: PrismaClient, actor: AuthenticatedUser, raw: unknown) {
  assertAdminUser(actor);
  return db.$transaction((tx) => publishLibraryExerciseInTransaction(tx, actor, raw), { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, timeout: 15000 });
}

/** Shared atomic publisher: bulk import records its checkpoint in the same transaction. */
export async function publishLibraryExerciseInTransaction(tx: Prisma.TransactionClient, actor: AuthenticatedUser, raw: unknown) {
  assertAdminUser(actor);
  const input = libraryInputSchema.parse(raw);
  if (input.exerciseId) await tx.$queryRaw`SELECT id FROM "Exercise" WHERE id = ${input.exerciseId}::uuid FOR UPDATE`;
  // Serialise publication against optional cleanup of never-published staged assets.
  for (const choice of [input.image, input.video]) {
    if (choice.action === "replace") await tx.$queryRaw`SELECT id FROM "CatalogueAsset" WHERE id = ${choice.assetId}::uuid FOR UPDATE`;
  }
  const existing = await validateInput(tx, actor, input);
  const selectedEquipment = await tx.equipment.findMany({ where: { id: { in: input.equipmentIds } } });
  const primaryEquipment = selectedEquipment.find((item) => item.id === existing?.equipmentId) ??
    selectedEquipment.find((item) => ["MACHINE", "DUMBBELL", "BARBELL", "BODYWEIGHT", "CARDIO"].includes(item.type)) ?? selectedEquipment[0];
  const data = {
    aliases: input.aliases ?? existing?.aliases ?? [], movementPattern: input.movementPattern === undefined ? existing?.movementPattern : input.movementPattern || null,
    variationTags: input.variationTags ?? existing?.variationTags ?? [],
    measurementType: input.measurementType, defaultDurationSeconds: input.defaultDurationSeconds,
    name: input.name, active: input.active, instructions: input.instructions || null,
    techniqueGuidance: input.techniqueGuidance || null, defaultTargetReps: input.defaultTargetReps,
    defaultRestSeconds: input.defaultRestSeconds, repMode: input.repMode,
    loadTrackingType: input.loadTrackingType, loadEntryMode: input.loadEntryMode,
    loadMultiplier: input.loadMultiplier, techniqueUrl: input.techniqueUrl ? youtubeTutorialUrl(input.techniqueUrl) : null,
    equipmentId: primaryEquipment?.id ?? null,
  };
  const exercise = existing ? await tx.exercise.update({ where: { id: existing.id }, data }) :
    await tx.exercise.create({ data: { ...data, slug: input.slug } });
  await tx.exerciseMuscle.deleteMany({ where: { exerciseId: exercise.id } });
  await tx.exerciseMuscle.createMany({ data: [
    { exerciseId: exercise.id, muscleId: input.primaryMuscleId, role: "PRIMARY" },
    ...input.secondaryMuscleIds.map((muscleId) => ({ exerciseId: exercise.id, muscleId, role: "SECONDARY" as const })),
  ] });
  await tx.exerciseRequiredEquipment.deleteMany({ where: { exerciseId: exercise.id } });
  await tx.exerciseRequiredEquipment.createMany({ data: input.equipmentIds.map((equipmentId) => ({ exerciseId: exercise.id, equipmentId })) });
  if (input.duplicateFromId) {
    const media = await tx.exerciseMedia.findMany({ where: { exerciseId: input.duplicateFromId, disabled: false } });
    for (const item of media) {
      const { id: _id, createdAt: _created, updatedAt: _updated, ...copy } = item;
      void _id; void _created; void _updated;
      await tx.exerciseMedia.create({ data: { ...copy, exerciseId: exercise.id } });
    }
  }
  await applyMedia(tx, exercise.id, "IMAGE", input.image, actor.id);
  await applyMedia(tx, exercise.id, "VIDEO", input.video, actor.id);
  const revisionId = await publishExerciseRevision(tx, exercise.id);
  return { exerciseId: exercise.id, slug: exercise.slug, revisionId };
}
