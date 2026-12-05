import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { previewLibraryExercise, publishLibraryExercise } from "../src/server/exercise-library";
import { v2 as cloudinary } from "cloudinary";
import { beginCloudinaryUpload, finishCloudinaryUpload } from "../src/server/cloudinary-media";
import { getExercisePrimaryMedia, getExerciseVideoMedia } from "../src/lib/exercise-media";
import { revisionMuscles } from "../src/lib/exercise-revisions";
import { type LibraryInput } from "../src/lib/library-input";


async function main() {
  const originalUrl = process.env.DATABASE_URL;
  assert(originalUrl && new URL(originalUrl).pathname.endsWith("_test"), "Requires an isolated _test database");
  const schema = "library_test_" + randomUUID().replaceAll("-", "");
  const control = new pg.Client({ connectionString: originalUrl });
  await control.connect();
  await control.query(`CREATE SCHEMA "${schema}"`);
  await control.query(`SET search_path TO "${schema}", public`);
  const url = new URL(originalUrl);
  url.searchParams.set("options", `-c search_path=${schema},public`);
  process.env.DATABASE_URL = url.toString();
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString: url.toString() }, { schema }) });
  try {
    const legacyExerciseId = randomUUID(), legacyMediaId = randomUUID();
    let legacySnapshot: unknown;
    for (const migration of (await readdir("prisma/migrations")).filter((value) => /^\d/.test(value)).sort()) {
      if (migration === "20261204190000_library_media") {
        await control.query('INSERT INTO "Exercise" (id,slug,name,"updatedAt") VALUES ($1,$2,$3,now())', [legacyExerciseId, "legacy-media", "Legacy media"]);
        await control.query('INSERT INTO "ExerciseMedia" (id,"exerciseId",role,kind,"storagePath","sourceFilename","altText","updatedAt") VALUES ($1,$2,$3,$4,$5,$6,$7,now())', [legacyMediaId, legacyExerciseId, "PRIMARY", "IMAGE", "/media/legacy-1280.webp", "legacy.png", "Legacy"]);
        await control.query("SELECT publish_exercise_revision($1::uuid)", [legacyExerciseId]);
        legacySnapshot = (await control.query('SELECT snapshot FROM "ExerciseRevision" WHERE "exerciseId"=$1', [legacyExerciseId])).rows[0].snapshot;
      }
      await control.query(await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"));
    }
    assert.equal((await db.exerciseMedia.findUniqueOrThrow({ where: { id: legacyMediaId } })).disabled, false);
    assert.deepEqual((await db.exerciseRevision.findFirstOrThrow({ where: { exerciseId: legacyExerciseId } })).snapshot, legacySnapshot);
    const actor = await db.user.create({ data: { email: "library@example.invalid", role: "ADMIN" } });
    const muscle = await db.muscle.create({ data: { slug: "chest", name: "Chest" } });
    const secondary = await db.muscle.create({ data: { slug: "triceps", name: "Triceps" } });
    const equipment = await db.equipment.create({ data: { slug: "weights", name: "Weights", type: "DUMBBELL" } });
    process.env.CLOUDINARY_CLOUD_NAME = "fixture-cloud";
    process.env.CLOUDINARY_API_KEY = "fixture-key";
    process.env.CLOUDINARY_API_SECRET = "fixture-secret";
    async function staged(kind: "IMAGE" | "VIDEO", checksum: string) {
      const ticket = await beginCloudinaryUpload(db, actor, { kind, checksum, filename: kind === "IMAGE" ? "image.webp" : "gemini.mp4" });
      assert(ticket.uploadId);
      const row = await db.catalogueUpload.findUniqueOrThrow({ where: { id: ticket.uploadId } });
      cloudinary.api.resource = async () => ({
        public_id: row.publicId, asset_id: randomUUID(), resource_type: kind === "IMAGE" ? "image" : "video", type: "upload",
        context: { custom: { vicgym_upload: row.id } }, version: 1234, format: kind === "IMAGE" ? "webp" : "mp4",
        bytes: kind === "IMAGE" ? 200000 : 1500000, width: 1280, height: 720,
        ...(kind === "VIDEO" ? { duration: 8, codec: "h264", video_metadata: { duration: 8, video: { codec: "h264" }, audio: {} } } : {}),
      });
      const finished = await finishCloudinaryUpload(db, actor, { uploadId: row.id });
      assert(finished.asset);
      const retry = await beginCloudinaryUpload(db, actor, { kind, checksum, filename: "retry" });
      assert.equal(retry.asset?.id, finished.asset.id);
      return finished.asset;
    }
    const image = await staged("IMAGE", "a".repeat(64));
    const video = await staged("VIDEO", "b".repeat(64));
    let input: LibraryInput = {
      measurementType: "REPETITIONS", defaultDurationSeconds: null, baseRevisionId: null, slug: "runtime-press", name: "Runtime press", active: true,
      instructions: "Press smoothly", techniqueGuidance: "Keep stable", defaultTargetReps: 12, defaultRestSeconds: 75,
      primaryMuscleId: muscle.id, secondaryMuscleIds: [secondary.id], equipmentIds: [equipment.id],
      repMode: "TOTAL", loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL", loadMultiplier: 2,
      techniqueUrl: "https://youtu.be/abcdefghijk",
      image: { action: "replace", assetId: image.id, alt: "Custom illustration" },
      video: { action: "replace", assetId: video.id, alt: "Demonstration" },
    };
    await assert.rejects(publishLibraryExercise(db, { ...actor, role: "USER" }, input));
    await previewLibraryExercise(db, actor, input);
    assert.equal(await db.exercise.count({ where: { slug: input.slug } }), 0);
    const first = await publishLibraryExercise(db, actor, input);
    await assert.rejects(publishLibraryExercise(db, actor, { ...input, exerciseId: first.exerciseId, baseRevisionId: first.revisionId, loadMultiplier: 1 }), /Duplicate/);
    const program = await db.workoutProgram.create({ data: { userId: actor.id, slug: "history", name: "History" } });
    const version = await db.programVersion.create({ data: { programId: program.id, versionNumber: 1, source: "IMPORT" } });
    const day = await db.workoutDay.create({ data: { programVersionId: version.id, name: "Day", slug: "day", rotationOrder: 1 } });
    await db.workoutExercise.create({ data: { workoutDayId: day.id, exerciseId: first.exerciseId, position: 1, sets: 3, restSeconds: 75 } });
    const session = await db.workoutSession.create({ data: { userId: actor.id, programVersionId: version.id, workoutDayId: day.id, workoutDayNameSnapshot: "Day", exerciseSessions: { create: { exerciseId: first.exerciseId, exerciseNameSnapshot: input.name, position: 1, plannedSets: 3, restSeconds: 75, autoRest: true } } }, include: { exerciseSessions: true } });
    await assert.rejects(publishLibraryExercise(db, actor, { ...input, exerciseId: first.exerciseId, baseRevisionId: first.revisionId, loadMultiplier: 1 }), /Duplicate/);
    const firstRevision = await db.exerciseRevision.findUniqueOrThrow({ where: { id: first.revisionId } });
    const originalMedia = await db.exerciseMedia.findMany({ where: { exerciseId: first.exerciseId } });
    input = { ...input, exerciseId: first.exerciseId, baseRevisionId: first.revisionId, techniqueGuidance: "Revised cue", primaryMuscleId: secondary.id, secondaryMuscleIds: [muscle.id], image: { action: "remove" }, video: { action: "keep" } };
    const second = await publishLibraryExercise(db, actor, input);
    const performed = await db.exerciseSession.findUniqueOrThrow({ where: { id: session.exerciseSessions[0].id }, include: { exerciseRevision: true } });
    assert.equal(performed.exerciseRevisionId, first.revisionId);
    assert.equal(revisionMuscles(performed.exerciseRevision, []).find((item) => item.role === "PRIMARY")?.muscle.slug, "chest");
    let media = await db.exerciseMedia.findMany({ where: { exerciseId: first.exerciseId } });
    assert.equal(getExercisePrimaryMedia({ media }), null);
    assert.equal(getExerciseVideoMedia({ media })?.storagePath, video.storagePath);
    assert.deepEqual((await db.exerciseRevision.findUniqueOrThrow({ where: { id: first.revisionId } })).snapshot, firstRevision.snapshot);
    await assert.rejects(publishLibraryExercise(db, actor, input), /changed/);
    input = { ...input, baseRevisionId: second.revisionId, image: { action: "replace", assetId: image.id, alt: "Restored illustration" }, video: { action: "remove" } };
    const third = await publishLibraryExercise(db, actor, input);
    media = await db.exerciseMedia.findMany({ where: { exerciseId: first.exerciseId } });
    assert(getExercisePrimaryMedia({ media })); assert.equal(getExerciseVideoMedia({ media }), null);
    for (const old of originalMedia) assert(media.some((item) => item.id === old.id), "Original media rows must survive replacement");
    const duplicate = await publishLibraryExercise(db, actor, { ...input, exerciseId: undefined, duplicateFromId: first.exerciseId, measurementType: "REPETITIONS", defaultDurationSeconds: null, baseRevisionId: null, slug: "runtime-copy", image: { action: "keep" }, video: { action: "keep" } });
    assert.notEqual(duplicate.exerciseId, first.exerciseId);
    const archive = await publishLibraryExercise(db, actor, { ...input, baseRevisionId: third.revisionId, active: false, image: { action: "keep" }, video: { action: "keep" } });
    assert.equal((await db.exercise.findUniqueOrThrow({ where: { id: first.exerciseId } })).active, false);
    await publishLibraryExercise(db, actor, { ...input, baseRevisionId: archive.revisionId, active: true, image: { action: "keep" }, video: { action: "keep" } });
    console.log("Verified library preview/publish/edit/duplicate/archive/reactivate, ownership, stale-write rejection, independent media removal/replacement, verified Cloudinary metadata and fingerprint deduplication (SDK fixtures; no live account calls).");
  } finally {
    await db.$disconnect();
    await control.query("SET search_path TO public");
    await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
