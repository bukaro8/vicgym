import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";

async function main() {
  const url = process.env.DATABASE_URL;
  assert(url && new URL(url).pathname.endsWith("_test"), "Requires isolated _test database");
  const client = new pg.Client({ connectionString: url });
  const schema = "revision_test_" + randomUUID().replaceAll("-", "");
  await client.connect();
  try {
    await client.query("BEGIN");
    await client.query(`CREATE SCHEMA "${schema}"`);
    await client.query(`SET LOCAL search_path TO "${schema}", public`);
    const directories = (await readdir("prisma/migrations")).filter((name) => /^\d/.test(name) && name <= "20261204170000_exercise_revisions").sort();
    const latest = directories.pop()!;
    assert.equal(latest, "20261204170000_exercise_revisions");
    for (const directory of directories) await client.query(await readFile(`prisma/migrations/${directory}/migration.sql`, "utf8"));
    const id = randomUUID(), muscle = randomUUID(), user = randomUUID(), program = randomUUID(), version = randomUUID(), day = randomUUID(), slot = randomUUID(), session = randomUUID(), performed = randomUUID(), set = randomUUID();
    await client.query('INSERT INTO "Exercise" (id, slug, name, "updatedAt") VALUES ($1, $2, $3, now())', [id, "seated-incline-dumbbell-biceps-curl", "Admin name"]);
    await client.query('INSERT INTO "Muscle" (id, slug, name, "updatedAt") VALUES ($1, $2, $3, now())', [muscle, "custom", "Custom"]);
    await client.query('INSERT INTO "ExerciseMuscle" VALUES ($1, $2, $3)', [id, muscle, "PRIMARY"]);
    await client.query('INSERT INTO "User" (id, email, "updatedAt") VALUES ($1, $2, now())', [user, "migration@example.invalid"]);
    await client.query('INSERT INTO "WorkoutProgram" (id, "userId", slug, name, "updatedAt") VALUES ($1,$2,$3,$4,now())', [program,user,"plan","Plan"]);
    await client.query('INSERT INTO "ProgramVersion" (id,"programId","versionNumber",source) VALUES ($1,$2,1,$3)', [version,program,"IMPORT"]);
    await client.query('INSERT INTO "WorkoutDay" (id,"programVersionId",slug,name,"rotationOrder","updatedAt") VALUES ($1,$2,$3,$4,1,now())', [day,version,"day","Day"]);
    await client.query('INSERT INTO "WorkoutExercise" (id,"workoutDayId","exerciseId",position,sets,"restSeconds","updatedAt") VALUES ($1,$2,$3,1,3,60,now())', [slot,day,id]);
    await client.query('INSERT INTO "WorkoutSession" (id,"userId","programVersionId","workoutDayId","workoutDayNameSnapshot","updatedAt") VALUES ($1,$2,$3,$4,$5,now())', [session,user,version,day,"Original day"]);
    await client.query('INSERT INTO "ExerciseSession" (id,"workoutSessionId","exerciseId",position,"exerciseNameSnapshot","plannedSets","restSeconds","autoRest","updatedAt") VALUES ($1,$2,$3,1,$4,3,60,true,now())', [performed,session,id,"Original exercise"]);
    await client.query('INSERT INTO "SetLog" (id,"exerciseSessionId","setNumber","targetReps","actualReps","weightKg","updatedAt") VALUES ($1,$2,1,12,11,7.5,now())', [set,performed]);
    await client.query((await readFile(`prisma/migrations/${latest}/migration.sql`, "utf8")).replace(/^BEGIN;/, "").replace(/COMMIT;\s*$/, ""));
    const result = await client.query('SELECT e.name, s."exerciseNameSnapshot", r.provenance, r.snapshot, l."weightKg" FROM "Exercise" e JOIN "ExerciseSession" s ON s."exerciseId"=e.id JOIN "ExerciseRevision" r ON r.id=s."exerciseRevisionId" JOIN "SetLog" l ON l."exerciseSessionId"=s.id WHERE e.id=$1', [id]);
    assert.equal(result.rows.length, 1);
    assert.equal(result.rows[0].name, "Admin name");
    assert.equal(result.rows[0].exerciseNameSnapshot, "Original exercise");
    assert.equal(result.rows[0].provenance, "RECONSTRUCTED");
    assert.equal(result.rows[0].snapshot.muscles[0].muscle.slug, "custom");
    assert.equal(Number(result.rows[0].weightKg), 7.5);
    assert.equal(result.rows[0].snapshot.defaultRestSeconds, 60);
    console.log("Verified populated V1 upgrade preserving identity, active session, classification provenance and legacy measurements.");
  } finally {
    await client.query("ROLLBACK");
    await client.end();
  }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
