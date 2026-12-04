/** Destructive only within a disposable local database whose name ends in _test. */
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { importCatalogue } from "../prisma/catalogue-import";
import { publishExerciseRevision } from "../src/server/catalogue-revisions";
import { completeWorkoutSnapshot } from "../src/server/complete-workout";
import { getExerciseHistory, getProgressOverview } from "../src/server/progress";
import { startWorkout } from "../src/server/workouts";
import { replayOfflineMutations } from "../src/server/sync";
import { randomUUID } from "node:crypto";

async function main() {
  const connectionString = process.env.CAPABILITY_TEST_DATABASE_URL;
  assert(connectionString, "Set CAPABILITY_TEST_DATABASE_URL to a disposable local _test database");
  const url = new URL(connectionString);
  assert(["localhost", "127.0.0.1"].includes(url.hostname) && url.pathname.endsWith("_test"), "Only isolated localhost _test databases allowed");
  const client = new pg.Client({ connectionString }); await client.connect();
  const db = new PrismaClient({ adapter: new PrismaPg({ connectionString }) });
  try {
    const existing = await client.query(`SELECT count(*)::int AS count FROM information_schema.tables WHERE table_schema='public'`);
    assert.equal(existing.rows[0].count, 0, "Use a new empty disposable test database");
    const dirs = (await readdir("prisma/migrations")).filter(n => /^\d/.test(n)).sort();
    for (const dir of dirs.filter(n => n < "20261205090000")) await client.query(await readFile(`prisma/migrations/${dir}/migration.sql`, "utf8"));
    const legacy = await client.query(`INSERT INTO "Exercise" (id,slug,name,"updatedAt") VALUES (gen_random_uuid(),'legacy-hold','Legacy hold',now()) RETURNING id`);
    const revision = await client.query('SELECT publish_exercise_revision($1::uuid) AS id', [legacy.rows[0].id]);
    const old = { id: legacy.rows[0].id, currentRevisionId: revision.rows[0].id };
    const prior = await client.query('SELECT snapshot FROM "ExerciseRevision" WHERE id=$1', [old.currentRevisionId]);
    const snapshot = JSON.stringify(prior.rows[0].snapshot);
    for (const dir of dirs.filter(n => n >= "20261205090000")) await client.query(await readFile(`prisma/migrations/${dir}/migration.sql`, "utf8"));
    assert.equal(JSON.stringify((await db.exerciseRevision.findUniqueOrThrow({ where: { id: old.currentRevisionId! } })).snapshot), snapshot);
    assert.equal((await db.exercise.findUniqueOrThrow({ where: { id: old.id } })).measurementType, "REPETITIONS");
    await importCatalogue(db, "v1-baseline");
    await importCatalogue(db, "v2-capabilities-1");
    const muscle = await db.muscle.findUniqueOrThrow({ where: { slug: "trapezius" } });
    const rack = await db.equipment.findUniqueOrThrow({ where: { slug: "squat-rack-safeties" } });
    assert.equal((await db.equipment.findUniqueOrThrow({ where: { slug: "flat-bench" } })).type, "BENCH");
    assert.equal((await db.equipment.findUniqueOrThrow({ where: { slug: "flat-bench" } })).available, true);
    assert.equal(rack.type, "RACK"); assert.equal(rack.available, false);
    await db.muscle.update({ where: { id: muscle.id }, data: { name: "Admin custom trapezius" } });
    await importCatalogue(db, "v2-capabilities-1");
    assert.equal((await db.muscle.findUniqueOrThrow({ where: { id: muscle.id } })).name, "Admin custom trapezius");
    const exercise = await db.exercise.create({ data: { slug: "test-duration-hold", name: "Timed hold", measurementType: "DURATION", defaultDurationSeconds: 30, loadTrackingType: "BODYWEIGHT", loadEntryMode: "BODYWEIGHT" } });
    await db.exerciseMuscle.create({ data: { exerciseId: exercise.id, muscleId: muscle.id, role: "PRIMARY" } });
    const revisionId = await db.$transaction(tx => publishExerciseRevision(tx, exercise.id));
    assert.equal(((await db.exerciseRevision.findUniqueOrThrow({ where: { id: revisionId } })).snapshot as { measurementType: string }).measurementType, "DURATION");
    const user = await db.user.create({ data: { email: "capability@example.invalid" } });
    const program = await db.workoutProgram.create({ data: { userId: user.id, slug: "duration-test", name: "Test", status: "ACTIVE" } });
    const version = await db.programVersion.create({ data: { programId: program.id, versionNumber: 1, source: "IMPORT" } });
    const day = await db.workoutDay.create({ data: { programVersionId: version.id, slug: "day", name: "Day", rotationOrder: 1 } });
    await db.workoutExercise.create({ data: { workoutDayId: day.id, exerciseId: exercise.id, position: 1, sets: 1, measurementType: "DURATION", targetDurationSeconds: 30, loadTrackingTypeSnapshot: "BODYWEIGHT", loadEntryModeSnapshot: "BODYWEIGHT", restSeconds: 45 } });
    await db.workoutProgram.update({ where: { id: program.id }, data: { activeVersionId: version.id } });
    await db.appSettings.create({ data: { userId: user.id, activeProgramId: program.id } });
    const started = await startWorkout(db, user.id, day.id);
    const session = await db.exerciseSession.findFirstOrThrow({ where: { workoutSessionId: started.id }, include: { setLogs: true } });
    assert.equal(session.measurementType, "DURATION"); assert.equal(session.setLogs[0].actualReps, null);
    const set = session.setLogs[0]; const now = new Date().toISOString();
    const results = await replayOfflineMutations(db, user.id, [{ id: randomUUID(), sequence: 1, type: "UPSERT_SET", sessionId: started.id, targetId: set.id, payload: { actualReps: null, actualDurationSeconds: 30, loadValue: null, weightKg: null, loadTrackingType: "BODYWEIGHT", completedAt: now }, createdAt: now, attempts: 0, lastError: null }]);
    assert.equal(results[0].status, "applied", results[0].error);
    const saved = await db.setLog.findUniqueOrThrow({ where: { id: set.id } });
    assert.equal(saved.actualDurationSeconds, 30); assert.equal(saved.actualReps, null);
    await assert.rejects(() => db.setLog.update({ where: { id: set.id }, data: { actualReps: 30 } }));
    await assert.rejects(() => db.exerciseRevision.update({ where: { id: revisionId }, data: { snapshot: {} } }));
    await db.$transaction(tx => completeWorkoutSnapshot(tx, user.id, started.id, {
      id: started.id, programVersionId: version.id, status: "COMPLETED", completedAt: new Date().toISOString(),
      exercises: [{ id: session.id, exerciseId: exercise.id, position: 1, plannedSets: 1, targetReps: 12, restSeconds: 45, autoRest: true,
        measurementType: "DURATION", targetDurationSeconds: 30, loadTrackingType: "BODYWEIGHT",
        sets: [{ id: set.id, setNumber: 1, targetReps: 12, actualReps: null, actualDurationSeconds: 30, weightKg: null, loadValue: null, loadTrackingType: "BODYWEIGHT", completedAt: now }] }],
    }));
    const history = await getExerciseHistory(db, user.id, exercise.slug);
    assert.equal(history!.current!.totalDurationSeconds, 30); assert.equal(history!.current!.volumeKgReps, null);
    await db.exerciseMuscle.deleteMany({ where: { exerciseId: exercise.id } });
    const abductors = await db.muscle.findUniqueOrThrow({ where: { slug: "hip-abductors" } });
    await db.exerciseMuscle.create({ data: { exerciseId: exercise.id, muscleId: abductors.id, role: "PRIMARY" } });
    await db.exercise.update({ where: { id: exercise.id }, data: { defaultDurationSeconds: 45 } });
    await db.$transaction(tx => publishExerciseRevision(tx, exercise.id));
    const stats = await getProgressOverview(db, user.id, "all");
    assert.equal(stats.primaryMuscles[0].name, "Admin custom trapezius");
    assert.equal((await db.exerciseSession.findUniqueOrThrow({ where: { id: session.id } })).targetDurationSeconds, 30);
    console.log("Verified baseline upgrade, immutable history, repeatable capability import, session pin, offline duration save and DB unit guards.");
  } finally { await db.$disconnect(); await client.end(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
