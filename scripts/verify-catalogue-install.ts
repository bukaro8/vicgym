import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { getPrisma } from "../src/lib/prisma";
import { catalogueVersion, importCatalogue } from "../prisma/catalogue-import";

async function main() {
  assert(process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).pathname.endsWith("_test"),
    "Requires an isolated database ending in _test");
  const db = getPrisma();
  try {
    await importCatalogue(db, catalogueVersion);
    const exercise = await db.exercise.findUniqueOrThrow({ where: { slug: "chest-press" } });
    const equipment = await db.equipment.findUniqueOrThrow({ where: { slug: "chest-press" } });
    const originalMuscles = await db.exerciseMuscle.findMany({ where: { exerciseId: exercise.id } });
    const media = await db.exerciseMedia.findFirstOrThrow({ where: { equipmentId: equipment.id } });
    try {
      await db.exercise.update({ where: { id: exercise.id }, data: { name: "Admin renamed", active: false } });
      await db.equipment.update({ where: { id: equipment.id }, data: { available: false } });
      await db.exerciseMuscle.deleteMany({ where: { exerciseId: exercise.id } });
      await db.exerciseMedia.update({ where: { id: media.id }, data: { storagePath: "/admin-replacement.webp" } });
      // Real entrypoint, real migrations, three application process lifecycles.
      for (let restart = 0; restart < 3; restart++) execFileSync("sh", ["docker-entrypoint.sh", "true"], { stdio: "inherit" });
      await importCatalogue(db, catalogueVersion);
      const after = await db.exercise.findUniqueOrThrow({ where: { slug: exercise.slug } });
      assert.equal(after.id, exercise.id);
      assert.equal(after.name, "Admin renamed");
      assert.equal(after.active, false);
      assert.equal((await db.equipment.findUniqueOrThrow({ where: { id: equipment.id } })).available, false);
      assert.equal(await db.exerciseMuscle.count({ where: { exerciseId: exercise.id } }), 0);
      assert.equal((await db.exerciseMedia.findUniqueOrThrow({ where: { id: media.id } })).storagePath, "/admin-replacement.webp");
      assert.equal(await db.catalogueImport.count({ where: { version: catalogueVersion } }), 1);
    } finally {
      await db.exercise.update({ where: { id: exercise.id }, data: { name: exercise.name, active: exercise.active } });
      await db.equipment.update({ where: { id: equipment.id }, data: { available: equipment.available } });
      await db.exerciseMedia.update({ where: { id: media.id }, data: { storagePath: media.storagePath } });
      await db.exerciseMuscle.createMany({ data: originalMuscles, skipDuplicates: true });
    }
  } finally { await db.$disconnect(); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
