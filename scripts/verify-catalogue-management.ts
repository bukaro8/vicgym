import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  previewCatalogueOperation,
  applyCatalogueOperation,
  dismissDuplicate,
} from "../src/server/catalogue-management";
import { publishLibraryExercise } from "../src/server/exercise-library";
import { preferredExercise } from "../src/server/exercise-redirects";
import { loadCatalogueLibrary } from "../src/server/catalogue-library";
import { detectDuplicateExercises } from "../src/lib/catalogue-duplicates";
import {
  resolvePreparedRevision,
  preparedExercise,
} from "../src/server/catalogue-revisions";
import { previewCoachImport } from "../src/server/coach-import";
import type { LibraryInput } from "../src/lib/library-input";
async function main() {
  const original = process.env.DATABASE_URL;
  assert(
    original &&
      new URL(original).pathname.endsWith("_test") &&
      ["localhost", "127.0.0.1"].includes(new URL(original).hostname),
    "Requires isolated local _test database",
  );
  const schema = "management_test_" + randomUUID().replaceAll("-", "");
  const control = new pg.Client({ connectionString: original });
  await control.connect();
  await control.query(`CREATE SCHEMA "${schema}"`);
  await control.query(`SET search_path TO "${schema}",public`);
  const url = new URL(original);
  url.searchParams.set("options", `-c search_path=${schema},public`);
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.toString() }, { schema }),
  });
  try {
    const migrations = (await readdir("prisma/migrations"))
      .filter((n) => /^\d/.test(n))
      .sort();
    const latest = "20261205150000_catalogue_management";
    assert(migrations.includes(latest));
    for (const name of migrations.filter((n) => n < latest))
      await control.query(
        await readFile(`prisma/migrations/${name}/migration.sql`, "utf8"),
      );
    const actor = await db.user.create({
      data: { email: "management@example.invalid", role: "ADMIN" },
    });
    const muscle = await db.muscle.create({
        data: { slug: "fixture-chest", name: "Fixture Chest" },
      }),
      second = await db.muscle.create({
        data: { slug: "fixture-triceps", name: "Fixture Triceps" },
      });
    const eq = await db.equipment.create({
      data: {
        slug: "fixture-dumbbells",
        name: "Fixture Dumbbells",
        type: "DUMBBELL",
      },
    });
    const originalId = randomUUID();
    await control.query(
      'INSERT INTO "Exercise" (id,slug,name,"loadEntryMode","loadMultiplier","updatedAt") VALUES ($1,$2,$3,$4,2,now())',
      [originalId, "legacy-press", "Legacy press", "PER_DUMBBELL"],
    );
    await control.query('INSERT INTO "ExerciseMuscle" VALUES ($1,$2,$3)', [
      originalId,
      muscle.id,
      "PRIMARY",
    ]);
    await control.query("SELECT publish_exercise_revision($1::uuid)", [
      originalId,
    ]);
    const before = await db.exerciseRevision.findFirstOrThrow({
      where: { exerciseId: originalId },
    });
    const programme = await db.workoutProgram.create({
        data: { userId: actor.id, slug: "history", name: "History" },
      }),
      version = await db.programVersion.create({
        select: { id: true },
        data: { programId: programme.id, versionNumber: 1, source: "IMPORT" },
      }),
      day = await db.workoutDay.create({
        data: {
          programVersionId: version.id,
          slug: "day",
          name: "Day",
          rotationOrder: 1,
        },
      });
    await control.query(
      'INSERT INTO "WorkoutExercise" (id,"workoutDayId","exerciseId",position,sets,"restSeconds","updatedAt") VALUES ($1,$2,$3,1,3,60,now())',
      [randomUUID(), day.id, originalId],
    );
    const session = await db.workoutSession.create({
      data: {
        userId: actor.id,
        programVersionId: version.id,
        workoutDayId: day.id,
        workoutDayNameSnapshot: "Day",
        exerciseSessions: {
          create: {
            exerciseId: originalId,
            exerciseNameSnapshot: "Legacy press",
            position: 1,
            plannedSets: 3,
            restSeconds: 60,
            autoRest: true,
            setLogs: {
              create: {
                setNumber: 1,
                targetReps: 12,
                actualReps: 10,
                weightKg: 7.5,
              },
            },
          },
        },
      },
      select: {
        id: true,
        // The fixture runs before later SetLog columns are installed.
        exerciseSessions: {
          select: { id: true, setLogs: { select: { id: true } } },
        },
      },
    });
    await control.query(
      await readFile(`prisma/migrations/${latest}/migration.sql`, "utf8"),
    );
    assert.deepEqual(
      (
        await db.exerciseRevision.findUniqueOrThrow({
          where: { id: before.id },
        })
      ).snapshot,
      before.snapshot,
      "Migration must not rewrite revisions",
    );
    for (const name of migrations.filter((n) => n > latest))
      await control.query(
        await readFile(`prisma/migrations/${name}/migration.sql`, "utf8"),
      );
    const input: LibraryInput = {
      baseRevisionId: null,
      slug: "donor",
      name: "Fixture press",
      aliases: ["DB fixture press"],
      movementPattern: "chest-press",
      variationTags: [],
      active: true,
      instructions: "Donor instructions",
      techniqueGuidance: "Control the press",
      measurementType: "REPETITIONS",
      defaultDurationSeconds: null,
      defaultTargetReps: 10,
      defaultRestSeconds: 75,
      primaryMuscleId: second.id,
      secondaryMuscleIds: [],
      equipmentIds: [eq.id],
      repMode: "TOTAL",
      loadTrackingType: "KILOGRAM",
      loadEntryMode: "PER_DUMBBELL",
      loadMultiplier: 2,
      techniqueUrl: "",
      image: { action: "keep" },
      video: { action: "keep" },
    };
    const donor = await publishLibraryExercise(db, actor, input),
      unused = await publishLibraryExercise(db, actor, {
        ...input,
        slug: "unused",
        name: "Unused press",
      });
    await db.bulkExerciseSource.create({
      data: {
        source: "fixture",
        sourceId: "donor",
        exerciseId: donor.exerciseId,
        revisionId: donor.revisionId,
        contentHash: "fixture-content",
      },
    });
    await db.exerciseMedia.create({
      data: {
        exerciseId: donor.exerciseId,
        role: "PRIMARY",
        kind: "IMAGE",
        storagePath: "/fixture/donor.webp",
        sourceFilename: "donor.webp",
        altText: "Donor",
      },
    });
    await db.workoutExercise.create({
      data: {
        workoutDayId: day.id,
        exerciseId: donor.exerciseId,
        position: 2,
        sets: 3,
        restSeconds: 75,
      },
    });
    const donorPerformed = await db.exerciseSession.create({
      data: {
        workoutSessionId: session.id,
        exerciseId: donor.exerciseId,
        exerciseNameSnapshot: "Donor",
        position: 2,
        plannedSets: 3,
        restSeconds: 75,
        autoRest: true,
        isAdHoc: true,
      },
    });
    await assert.rejects(
      previewCatalogueOperation(
        db,
        { ...actor, role: "USER" },
        { kind: "ARCHIVE", ids: [originalId] },
      ),
    );
    const removal = await previewCatalogueOperation(db, actor, {
      kind: "DELETE",
      ids: [originalId, unused.exerciseId],
    });
    const plan = removal.preview as { eligible: unknown[]; blocked: unknown[] };
    assert.equal(plan.eligible.length, 1);
    assert.equal(plan.blocked.length, 1);
    await applyCatalogueOperation(db, actor, removal.id);
    const tombstone = await db.exercise.findUniqueOrThrow({
      where: { id: unused.exerciseId },
    });
    assert(tombstone.deletedAt);
    assert.equal(tombstone.active, false);
    assert.equal(
      await db.exerciseRevision.count({
        where: { exerciseId: unused.exerciseId },
      }),
      1,
    );
    await assert.rejects(
      publishLibraryExercise(db, actor, {
        ...input,
        exerciseId: unused.exerciseId,
        baseRevisionId: unused.revisionId,
        slug: "unused",
      }),
      /removed/,
    );
    await db.$transaction(async (tx) => {
      const old = await resolvePreparedRevision(
        tx,
        unused.exerciseId,
        new Date(),
      );
      assert.equal(preparedExercise(tombstone, old).loadMultiplier, 2);
    });
    const merge = await previewCatalogueOperation(db, actor, {
      kind: "MERGE",
      ids: [originalId, donor.exerciseId],
      preferredId: originalId,
      metadataFromId: donor.exerciseId,
      fields: ["instructions", "muscles", "equipment", "image"],
    });
    await applyCatalogueOperation(db, actor, merge.id);
    const count = await db.exerciseRevision.count();
    await applyCatalogueOperation(db, actor, merge.id);
    assert.equal(
      await db.exerciseRevision.count(),
      count,
      "Replay must be idempotent",
    );
    const preferred = await db.exercise.findUniqueOrThrow({
      where: { id: originalId },
      include: { media: true },
    });
    assert.equal(preferred.instructions, "Donor instructions");
    assert(preferred.aliases.includes(input.name));
    assert.equal(preferred.media[0].storagePath, "/fixture/donor.webp");
    assert.equal(
      (await db.exercise.findUniqueOrThrow({ where: { id: donor.exerciseId } }))
        .mergedIntoId,
      originalId,
    );
    assert.equal(
      (await preferredExercise(db, donor.exerciseId)).id,
      originalId,
    );
    assert(
      (await loadCatalogueLibrary(db))
        .find((e) => e.id === originalId)!
        .sources.includes("fixture"),
    );
    assert.equal(
      (
        await db.bulkExerciseSource.findUniqueOrThrow({
          where: { source_sourceId: { source: "fixture", sourceId: "donor" } },
        })
      ).exerciseId,
      donor.exerciseId,
      "Merge must not rewrite source receipts",
    );
    assert.equal(
      (
        await db.exerciseSession.findUniqueOrThrow({
          where: { id: donorPerformed.id },
        })
      ).exerciseRevisionId,
      donor.revisionId,
    );
    assert.equal(
      (
        await db.workoutExercise.findFirstOrThrow({
          where: { exerciseId: donor.exerciseId },
        })
      ).exerciseRevisionId,
      donor.revisionId,
    );
    assert.deepEqual(
      (
        await db.exerciseRevision.findUniqueOrThrow({
          where: { id: before.id },
        })
      ).snapshot,
      before.snapshot,
    );
    assert.equal(
      Number(
        (
          await db.setLog.findUniqueOrThrow({
            where: { id: session.exerciseSessions[0].setLogs[0].id },
          })
        ).weightKg,
      ),
      7.5,
    );
    await assert.rejects(
      db.exercise.update({
        where: { id: donor.exerciseId },
        data: { active: true },
      }),
    );
    const newUser = await db.user.create({
      data: { email: "future@example.invalid" },
    });
    const imported = await previewCoachImport(
      db,
      newUser.id,
      JSON.stringify({
        schemaVersion: 2,
        operation: "create-programme",
        program: { slug: "future", name: "Future" },
        days: [
          {
            slug: "day",
            name: "Day",
            rotationOrder: 1,
            exercises: [
              {
                exercise: input.slug,
                sets: 3,
                targetReps: 12,
                load: { type: "kg", value: 5 },
                restSeconds: 60,
                autoRest: true,
                position: 1,
              },
            ],
          },
        ],
      }),
    );
    assert.equal(
      imported.days[0].exercises[0].slug,
      "legacy-press",
      "Future selections must resolve the preferred identity",
    );
    const stale = await previewCatalogueOperation(db, actor, {
      kind: "ARCHIVE",
      ids: [originalId],
    });
    await db.exercise.update({
      where: { id: originalId },
      data: { name: "Changed after preview" },
    });
    await assert.rejects(
      applyCatalogueOperation(db, actor, stale.id),
      /changed after preview/,
    );
    const archive = await previewCatalogueOperation(db, actor, {
      kind: "ARCHIVE",
      ids: [originalId, donor.exerciseId],
    });
    await applyCatalogueOperation(db, actor, archive.id);
    assert.equal(
      (await db.exercise.findUniqueOrThrow({ where: { id: originalId } }))
        .active,
      false,
    );
    const activate = await previewCatalogueOperation(db, actor, {
      kind: "REACTIVATE",
      ids: [originalId, donor.exerciseId],
    });
    await applyCatalogueOperation(db, actor, activate.id);
    assert.equal(
      (await db.exercise.findUniqueOrThrow({ where: { id: originalId } }))
        .active,
      true,
    );
    assert.equal(
      (await db.exercise.findUniqueOrThrow({ where: { id: donor.exerciseId } }))
        .active,
      false,
    );
    const one = await publishLibraryExercise(db, actor, {
        ...input,
        slug: "duplicate-one",
      }),
      two = await publishLibraryExercise(db, actor, {
        ...input,
        slug: "duplicate-two",
      });
    const pair = detectDuplicateExercises(await loadCatalogueLibrary(db)).find(
      (c) =>
        [c.leftId, c.rightId].includes(one.exerciseId) &&
        [c.leftId, c.rightId].includes(two.exerciseId),
    )!;
    assert(pair);
    const dismissed = await dismissDuplicate(
      db,
      actor,
      pair.pairKey,
      "Reviewed different purpose",
    );
    assert.equal(dismissed.fingerprint, pair.fingerprint);
    await publishLibraryExercise(db, actor, {
      ...input,
      slug: "duplicate-two",
      exerciseId: two.exerciseId,
      baseRevisionId: two.revisionId,
      techniqueGuidance: "New cue",
    });
    const changed = detectDuplicateExercises(
      await loadCatalogueLibrary(db),
    ).find((c) => c.pairKey === pair.pairKey)!;
    assert.notEqual(changed.fingerprint, dismissed.fingerprint);
    const draft = randomUUID();
    await control.query(
      'INSERT INTO "Exercise" (id,slug,name,active,"updatedAt") VALUES ($1,$2,$3,false,now())',
      [draft, "unpublished", "Unpublished"],
    );
    const draftRemoval = await previewCatalogueOperation(db, actor, {
      kind: "DELETE",
      ids: [draft],
    });
    await applyCatalogueOperation(db, actor, draftRemoval.id);
    assert.equal(await db.exercise.findUnique({ where: { id: draft } }), null);
    console.log(
      "Verified populated additive upgrade, selection/confirmation/stale protection, reference-protected removal, retained revision/offline tombstones, physical deletion before publication, archive/reactivation, merge metadata/media/aliases, unchanged programme and workout pins/measurements, future slug redirects, idempotency and versioned duplicate dismissal.",
    );
  } finally {
    await db.$disconnect();
    await control.query("SET search_path TO public");
    await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
