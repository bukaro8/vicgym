import assert from "node:assert/strict";
import { getPrisma } from "../src/lib/prisma";
import { resolvePreparedRevision, publishExerciseRevision } from "../src/server/catalogue-revisions";
import { revisionMuscles } from "../src/lib/exercise-revisions";

async function main() {
  assert(process.env.DATABASE_URL && new URL(process.env.DATABASE_URL).pathname.endsWith("_test"), "Requires isolated _test database");
  const db = getPrisma();
  const rollback = new Error("ROLLBACK_TEST");
  try {
    await db.$transaction(async (tx) => {
      const exercise = await tx.exercise.create({ data: { slug: "runtime-revision-regression", name: "Runtime exercise", instructions: "Database instructions", techniqueGuidance: "Database cue", defaultRestSeconds: 47 } });
      const chest = await tx.muscle.findUniqueOrThrow({ where: { slug: "chest" } });
      const biceps = await tx.muscle.findUniqueOrThrow({ where: { slug: "biceps" } });
      await tx.exerciseMuscle.create({ data: { exerciseId: exercise.id, muscleId: chest.id, role: "PRIMARY" } });
      const equipment = await tx.equipment.findMany({ take: 2 });
      await tx.exerciseRequiredEquipment.createMany({ data: equipment.map((item) => ({ exerciseId: exercise.id, equipmentId: item.id })) });
      const firstId = await publishExerciseRevision(tx, exercise.id);
      const user = await tx.user.create({ data: { email: "revision-regression@example.invalid" } });
      const program = await tx.workoutProgram.create({ data: { userId: user.id, slug: "revision-regression", name: "Regression" } });
      const version = await tx.programVersion.create({ data: { programId: program.id, versionNumber: 1, source: "IMPORT" } });
      const day = await tx.workoutDay.create({
        data: { programVersionId: version.id, slug: "day", name: "Day", rotationOrder: 1,
          workoutExercises: { create: { exerciseId: exercise.id, position: 1, sets: 1, restSeconds: 47 } } },
        include: { workoutExercises: true },
      });
      assert.equal(day.workoutExercises[0].exerciseRevisionId, firstId);
      await tx.exerciseMuscle.deleteMany({ where: { exerciseId: exercise.id } });
      await tx.exerciseMuscle.create({ data: { exerciseId: exercise.id, muscleId: biceps.id, role: "PRIMARY" } });
      const secondId = await publishExerciseRevision(tx, exercise.id);
      assert.notEqual(firstId, secondId);
      await tx.exercise.update({ where: { id: exercise.id }, data: { active: false } });
      const session = await tx.workoutSession.create({ data: { userId: user.id, programVersionId: version.id, workoutDayId: day.id, workoutDayNameSnapshot: day.name, exerciseSessions: { create: { exerciseId: exercise.id, exerciseNameSnapshot: exercise.name, position: 1, plannedSets: 1, restSeconds: 47, autoRest: true } } }, include: { exerciseSessions: { include: { exerciseRevision: true } } } });
      const prepared = await resolvePreparedRevision(tx, exercise.id, session.startedAt, firstId);
      assert.equal(prepared.id, firstId, "Archived offline prepared pins must resolve without substituting the latest revision");
      const legacy = await tx.exercise.findUniqueOrThrow({ where: { slug: "chest-press" } });
      const baseline = await tx.exerciseRevision.findFirst({ where: { exerciseId: legacy.id, provenance: "RECONSTRUCTED" } });
      if (baseline) {
        const reconstructed = await resolvePreparedRevision(tx, legacy.id, new Date("2020-01-01"));
        assert.equal(reconstructed.provenance, "RECONSTRUCTED");
      }
      const pinned = session.exerciseSessions[0].exerciseRevision!;
      assert.equal(pinned.id, firstId, "Old programme must execute its original revision after reclassification and archival");
      assert.equal(revisionMuscles(pinned, [])[0].muscle.slug, "chest", "Historical statistics must retain original classification");
      const current = await tx.exerciseRevision.findUniqueOrThrow({ where: { id: secondId } });
      assert.equal(revisionMuscles(current, [])[0].muscle.slug, "biceps");
      const snapshot = pinned.snapshot as { defaultRestSeconds: number; equipment: unknown[] };
      assert.equal(snapshot.defaultRestSeconds, 47);
      assert.equal(snapshot.equipment.length, 2);
      await tx.$executeRawUnsafe("SAVEPOINT immutable_test");
      await assert.rejects(tx.exerciseRevision.update({ where: { id: firstId }, data: { provenance: "RECONSTRUCTED" } }));
      await tx.$executeRawUnsafe("ROLLBACK TO SAVEPOINT immutable_test");
      throw rollback;
    });
  } catch (error) { if (error !== rollback) throw error; }
  finally { await db.$disconnect(); }
  console.log("Verified runtime creation, multiple equipment, immutable revisions, archival and historical classification stability.");
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
