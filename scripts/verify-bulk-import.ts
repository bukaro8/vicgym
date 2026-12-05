import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { publishLibraryExercise } from "../src/server/exercise-library";
import { approveBulkItems, checkpointBulkAssets, listBulkImports, previewBulkImport, publishBulkItem } from "../src/server/bulk-exercise-import";
import type { BulkPreview } from "../src/lib/bulk-exercise-package";
import type { LibraryInput } from "../src/lib/library-input";
import { BlobReader, TextWriter, ZipReader } from "@zip.js/zip.js";
import type { EquipmentType, MediaKind } from "../src/generated/prisma/enums";
import { Prisma } from "../src/generated/prisma/client";
import { existsSync } from "node:fs";

async function main() {
  const originalUrl = process.env.DATABASE_URL;
  assert(originalUrl && new URL(originalUrl).pathname.endsWith("_test") && ["localhost", "127.0.0.1"].includes(new URL(originalUrl).hostname), "Requires an isolated local _test database");
  const schema = "bulk_test_" + randomUUID().replaceAll("-", "");
  const control = new pg.Client({ connectionString: originalUrl }); await control.connect();
  await control.query(`CREATE SCHEMA "${schema}"`); await control.query(`SET search_path TO "${schema}", public`);
  const url = new URL(originalUrl); url.searchParams.set("options", `-c search_path=${schema},public`);
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }, { schema }) });
  try {
    const migrations = (await readdir("prisma/migrations")).filter((n) => /^\d/.test(n)).sort();
    const last = migrations.pop()!; assert.equal(last, "20261205120000_bulk_exercise_imports");
    for (const name of migrations) await control.query(await readFile(`prisma/migrations/${name}/migration.sql`, "utf8"));
    const actor = await db.user.create({ data: { email: "bulk@example.invalid", role: "ADMIN" } });
    const muscle = await db.muscle.create({ data: { slug: "chest", name: "Chest" } });
    const input: LibraryInput = { slug: "legacy", name: "Legacy exercise", baseRevisionId: null, active: true, instructions: "Original instructions", techniqueGuidance: "Original guidance", measurementType: "REPETITIONS", defaultDurationSeconds: null, defaultTargetReps: 10, defaultRestSeconds: 75, primaryMuscleId: muscle.id, secondaryMuscleIds: [], equipmentIds: [], repMode: "TOTAL", loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL", loadMultiplier: 2, techniqueUrl: "", image: { action: "keep" }, video: { action: "keep" } };
    const first = await publishLibraryExercise(db, actor, input);
    const legacyMedia = await db.exerciseMedia.create({ data: { exerciseId: first.exerciseId, role: "PRIMARY", kind: "IMAGE", storagePath: "/legacy.webp", sourceFilename: "legacy.webp", altText: "Legacy" } });
    const program = await db.workoutProgram.create({ data: { userId: actor.id, slug: "history", name: "History" } });
    const version = await db.programVersion.create({ data: { programId: program.id, versionNumber: 1, source: "IMPORT" } });
    const day = await db.workoutDay.create({ data: { programVersionId: version.id, slug: "day", name: "Day", rotationOrder: 1 } });
    const session = await db.workoutSession.create({ data: { userId: actor.id, programVersionId: version.id, workoutDayId: day.id, workoutDayNameSnapshot: "Day", exerciseSessions: { create: { exerciseId: first.exerciseId, position: 1, exerciseNameSnapshot: input.name, plannedSets: 3, restSeconds: 75, autoRest: true, setLogs: { create: { setNumber: 1, targetReps: 10, actualReps: 9, weightKg: 7.5 } } } } }, include: { exerciseSessions: { include: { setLogs: true } } } });
    const before = await db.exerciseRevision.findUniqueOrThrow({ where: { id: first.revisionId } });
    await control.query(await readFile(`prisma/migrations/${last}/migration.sql`, "utf8"));
    assert.deepEqual(await db.exerciseRevision.findUniqueOrThrow({ where: { id: first.revisionId } }), before);
    assert.equal(await db.bulkExerciseImport.count(), 0);
    const record = { sourceId: "legacy-source", sourceUrl: "https://example.invalid/legacy", input: { ...input, exerciseId: first.exerciseId, baseRevisionId: first.revisionId, instructions: "Updated instructions" }, primaryMuscle: "chest", secondaryMuscles: [], equipment: [] };
    const newRecord = { ...record, sourceId: "new-duration", input: { ...input, slug: "new-duration", name: "Duration hold", measurementType: "DURATION", defaultDurationSeconds: 30 }, video: { path: "media/hold.mp4", sha256: "a".repeat(64), bytes: 2000 } };
    const manifest = { format: "vicgym-exercises-v1", name: "Regression package", source: "fixture", exercises: [record, newRecord] };
    await assert.rejects(previewBulkImport(db, { ...actor, role: "USER" }, manifest));
    const batch = await previewBulkImport(db, actor, manifest);
    assert.equal(await db.exercise.count(), 1, "Preview cannot publish exercises");
    assert(batch.items.every((i) => !(i.preview as unknown as BulkPreview).issues.length));
    const existingItem = batch.items.find((i) => i.sourceId === "legacy-source")!;
    const newItem = batch.items.find((i) => i.sourceId === "new-duration")!;
    await assert.rejects(publishBulkItem(db, actor, existingItem.id, false), /Approve/);
    await approveBulkItems(db, actor, batch.items.map((i) => i.id), false);
    const concurrent = await Promise.allSettled([publishBulkItem(db, actor, existingItem.id, false), publishBulkItem(db, actor, existingItem.id, false)]);
    assert(concurrent.some((r) => r.status === "fulfilled"), "At least one concurrent publication must succeed");
    assert.equal((await db.exercise.findUniqueOrThrow({ where: { id: first.exerciseId } })).slug, input.slug);
    assert.equal((await db.exerciseMedia.findUniqueOrThrow({ where: { id: legacyMedia.id } })).disabled, false);
    assert.deepEqual((await db.exerciseRevision.findUniqueOrThrow({ where: { id: first.revisionId } })).snapshot, before.snapshot);
    const history = await db.exerciseSession.findUniqueOrThrow({ where: { id: session.exerciseSessions[0].id }, include: { setLogs: true } });
    assert.equal(history.exerciseRevisionId, first.revisionId); assert.equal(Number(history.setLogs[0].weightKg), 7.5);
    const revisionCount = await db.exerciseRevision.count();
    await publishBulkItem(db, actor, existingItem.id, false);
    assert.equal(await db.exerciseRevision.count(), revisionCount, "Retry must not create another revision");
    await assert.rejects(publishBulkItem(db, actor, newItem.id, false), /Upload the video/);
    assert.equal(await db.exercise.count(), 1, "Failed import must roll back exercise creation");
    const asset = await db.catalogueAsset.create({ data: { ownerId: actor.id, kind: "VIDEO", storagePath: "https://res.cloudinary.com/fixture/video/upload/v1/hold.mp4", sourceFilename: "hold.mp4", byteSize: 2000, width: 704, height: 504, durationSeconds: 1 } });
    await checkpointBulkAssets(db, actor, newItem.id, { videoAssetId: asset.id });
    const resumed = (await listBulkImports(db, actor))[0];
    assert.equal(resumed.items.find((i) => i.id === newItem.id)?.videoAssetId, asset.id);
    await publishBulkItem(db, actor, newItem.id, false);
    assert.equal((await db.exercise.findUniqueOrThrow({ where: { slug: "new-duration" } })).measurementType, "DURATION");
    const same = await previewBulkImport(db, actor, manifest); assert.equal(same.id, batch.id);
    const revisedPackage = await previewBulkImport(db, actor, { ...manifest, name: "Repacked", exercises: [record] });
    assert.equal(revisedPackage.items[0].status, "DONE", "Source identity must be deduplicated across packages");
    assert.equal(await db.exercise.count(), 2); assert.equal(await db.bulkExerciseSource.count(), 2);
    const latest = await db.exercise.findUniqueOrThrow({ where: { id: first.exerciseId } });
    const explicitUpdate = { ...record, input: { ...record.input, baseRevisionId: latest.currentRevisionId, techniqueGuidance: "Explicit later update" } };
    const updatePackage = await previewBulkImport(db, actor, { ...manifest, name: "Explicit source update", exercises: [explicitUpdate] });
    assert.equal(updatePackage.items[0].status, "READY");
    await approveBulkItems(db, actor, [updatePackage.items[0].id], false);
    await publishBulkItem(db, actor, updatePackage.items[0].id, false);
    assert.equal(await db.exercise.count(), 2, "An explicit source update must retain the mapped identity");
    assert.equal((await db.exercise.findUniqueOrThrow({ where: { id: first.exerciseId } })).techniqueGuidance, "Explicit later update");
    assert.deepEqual((await db.exerciseRevision.findUniqueOrThrow({ where: { id: first.revisionId } })).snapshot, before.snapshot);
    if (existsSync("fitify-catalogue/packages/fitify-approved-338-v1.zip") && existsSync("fitify-catalogue/data/production-catalogue.json")) {
      // Fixture copied from the previously exported read-only snapshot, never a production connection.
      const exported = JSON.parse(await readFile("fitify-catalogue/data/production-catalogue.json", "utf8")) as {
        muscles: Array<{ id: string; slug: string; name: string }>; equipment: Array<{ id: string; slug: string; name: string; type: EquipmentType; available: boolean }>;
        exercises: Array<LibraryInput & { id: string; currentRevisionId: string; currentRevision: { id: string; version: number; provenance: string; snapshot: Prisma.InputJsonValue }; requiredEquipment: Array<{ equipmentId: string }>; media: Array<{ kind: MediaKind; disabled: boolean }> }>;
      };
      for (const m of exported.muscles) await db.muscle.upsert({ where: { slug: m.slug }, create: { id: m.id, slug: m.slug, name: m.name }, update: {} });
      const equipmentIds = new Map<string, string>();
      for (const e of exported.equipment) {
        const row = await db.equipment.upsert({ where: { slug: e.slug }, create: { id: e.id, slug: e.slug, name: e.name, type: e.type, available: e.available }, update: { available: e.available } });
        equipmentIds.set(e.id, row.id);
      }
      for (const e of exported.exercises) {
        const data = { id: e.id, slug: e.slug, name: e.name, active: e.active, measurementType: e.measurementType, defaultDurationSeconds: e.defaultDurationSeconds, defaultTargetReps: e.defaultTargetReps, defaultRestSeconds: e.defaultRestSeconds, repMode: e.repMode, loadEntryMode: e.loadEntryMode, loadTrackingType: e.loadTrackingType, loadMultiplier: Number(e.loadMultiplier) };
        await db.exercise.create({ data });
        await db.exerciseRevision.create({ data: { id: e.currentRevision.id, exerciseId: e.id, version: e.currentRevision.version, provenance: e.currentRevision.provenance, snapshot: e.currentRevision.snapshot } });
        await db.exercise.update({ where: { id: e.id }, data: { currentRevisionId: e.currentRevisionId } });
        await db.exerciseRequiredEquipment.createMany({ data: e.requiredEquipment.map((r) => ({ exerciseId: e.id, equipmentId: equipmentIds.get(r.equipmentId)! })) });
        for (const [i, media] of e.media.entries()) await db.exerciseMedia.create({ data: { exerciseId: e.id, kind: media.kind, disabled: media.disabled, role: "PRIMARY", storagePath: `/fixture/${e.slug}-${i}`, sourceFilename: `fixture-${i}`, altText: e.name } });
      }
      const count = await db.exercise.count();
      const reader = new ZipReader(new BlobReader(new Blob([await readFile("fitify-catalogue/packages/fitify-approved-338-v1.zip")])));
      const entries = await reader.getEntries(); const entry = entries.find((e) => e.filename === "manifest.json"); assert(entry && !entry.directory);
      const manifest = JSON.parse(await entry.getData(new TextWriter())); await reader.close();
      const full = await previewBulkImport(db, actor, manifest);
      const previews = full.items.map((i) => i.preview as unknown as BulkPreview);
      assert.equal(previews.filter((p) => p.issues.length).length, 0, JSON.stringify(previews.filter((p) => p.issues.length).map((p) => [p.input.slug, p.issues])));
      assert.equal(previews.filter((p) => p.classification === "Existing exercise").length, 27);
      assert.equal(await db.exercise.count(), count, "Full Fitify preview must not import any exercise");
      console.log(`Fitify package database preview: ${full.items.length} validated, 27 existing, ${previews.filter((p) => p.classification === "New exercise").length} new, ${previews.filter((p) => p.classification === "Potential duplicate").length} potential duplicates, 0 blocked. Used a local copy of the prior export only; no Fitify exercises imported.`);
    }
    console.log("Verified additive upgrade on populated catalogue, read-only preview, selective approval, revision/measurement/history/media preservation, failed publication rollback, persisted asset resume, retry idempotency and cross-package source deduplication. No live Cloudinary calls.");
  } finally { await db.$disconnect(); await control.query("SET search_path TO public"); await control.query(`DROP SCHEMA "${schema}" CASCADE`); await control.end(); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
