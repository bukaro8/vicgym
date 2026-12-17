import {getCoachingProfile,saveCoachingProfile} from "../src/server/coaching-profile";
import {emptyCoachingProfile} from "../src/lib/coaching-profile";
import {
  exportAiCoachingContext,
  importAiCoachingDraft,
} from "../src/server/ai-coaching";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, readdir } from "node:fs/promises";
import pg from "pg";
import { PrismaClient } from "../src/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { publishLibraryExercise } from "../src/server/exercise-library";
import {
  builderCatalogue,
  createProgrammeDraft,
  saveProgrammeDraft,
  previewProgrammeDraft,
  publishProgrammeDraft,
  archiveProgramme,
  activateBuilderProgramme,
  archiveProgrammeDraft,
} from "../src/server/programme-builder";
import {
  defaultBuilderSlot,
  analyseProgramme,
  type BuilderDocument,
} from "../src/lib/programme-builder";
import { startWorkout } from "../src/server/workouts";
import { completeWorkoutSnapshot } from "../src/server/complete-workout";
import { applyCoachImport } from "../src/server/coach-import";
import type { LibraryInput } from "../src/lib/library-input";
async function main() {
  const original = process.env.DATABASE_URL;
  assert(
    original &&
      new URL(original).pathname.endsWith("_test") &&
      ["localhost", "127.0.0.1"].includes(new URL(original).hostname),
    "Requires isolated local _test database",
  );
  const schema = `builder_test_${randomUUID().replaceAll("-", "")}`,
    control = new pg.Client({ connectionString: original });
  await control.connect();
  await control.query(`CREATE SCHEMA "${schema}"`);
  await control.query(`SET search_path TO "${schema}",public`);
  const url = new URL(original);
  url.searchParams.set("options", `-c search_path=${schema},public`);
  const db = new PrismaClient({
    adapter: new PrismaPg({ connectionString: url.toString() }, { schema }),
  });
  try {
    const migration = "20261205170000_visual_programme_builder",
      migrations = (await readdir("prisma/migrations"))
        .filter((n) => /^\d/.test(n))
        .sort();
    for (const n of migrations.filter((n) => n < migration))
      await control.query(
        await readFile(`prisma/migrations/${n}/migration.sql`, "utf8"),
      );
    const actor = await db.user.create({
        data: { email: "builder-admin@example.invalid", role: "ADMIN" },
      }),
      other = await db.user.create({
        data: { email: "builder-other@example.invalid", role: "ADMIN" },
      }),
      trainee = await db.user.create({
        data: { email: "builder-trainee@example.invalid" },
      }),
      second = await db.user.create({
        data: { email: "builder-second@example.invalid" },
      });
    const chest = await db.muscle.create({
        data: { slug: "chest", name: "Chest", groupName: "Upper body" },
      }),
      glutes = await db.muscle.create({
        data: { slug: "glutes", name: "Glutes", groupName: "Hips" },
      });
    const eq = await db.equipment.create({
      data: {
        slug: "dumbbells",
        name: "Dumbbells",
        type: "DUMBBELL",
        available: true,
      },
    });
    const input: LibraryInput = {
      baseRevisionId: null,
      slug: "fixture-press",
      name: "Fixture press",
      active: true,
      instructions: "Press under control",
      techniqueGuidance: "Keep stable",
      defaultTargetReps: 10,
      defaultRestSeconds: 75,
      defaultDurationSeconds: null,
      measurementType: "REPETITIONS",
      primaryMuscleId: chest.id,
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
    const press = await publishLibraryExercise(db, actor, input);
    await publishLibraryExercise(db, actor, {
      ...input,
      slug: "fixture-hold",
      name: "Fixture hold",
      measurementType: "DURATION",
      defaultDurationSeconds: 30,
      loadTrackingType: "BODYWEIGHT",
      loadEntryMode: "BODYWEIGHT",
      loadMultiplier: 1,
      equipmentIds: [],
    });
    await publishLibraryExercise(db, actor, {
      ...input,
      slug: "fixture-machine",
      name: "Fixture machine",
      loadTrackingType: "MACHINE_LEVEL",
      loadEntryMode: "STACK_TOTAL",
      loadMultiplier: 1,
      equipmentIds: [],
    });
    const program = await db.workoutProgram.create({
      data: {
        userId: trainee.id,
        slug: "legacy-plan",
        name: "Legacy plan",
        status: "DRAFT",
      },
    });
    const v1 = await db.programVersion.create({
      data: { programId: program.id, versionNumber: 1, source: "IMPORT" },
      select: { id: true },
    });
    const day = await db.workoutDay.create({
      data: {
        programVersionId: v1.id,
        slug: "upper",
        name: "Upper",
        rotationOrder: 1,
      },
    });
    await control.query(
      'INSERT INTO "WorkoutExercise" (id,"workoutDayId","exerciseId","exerciseRevisionId",position,sets,"targetReps","plannedWeightKg","restSeconds","updatedAt") VALUES ($1,$2,$3,$4,1,1,10,7.5,75,now())',
      [randomUUID(), day.id, press.exerciseId, press.revisionId],
    );
    // Populate the historical settings schema before later columns exist.
    await db.workoutProgram.update({
      where: { id: program.id },
      data: { activeVersionId: v1.id, status: "ACTIVE", activatedAt: new Date() },
    });
    await control.query(
      'INSERT INTO "AppSettings" ("userId","activeProgramId","updatedAt") VALUES ($1,$2,now())',
      [trainee.id, program.id],
    );
    const legacy = await db.workoutSession.create({
      data: {
        userId: trainee.id,
        programVersionId: v1.id,
        workoutDayId: day.id,
        workoutDayNameSnapshot: "Upper",
        exerciseSessions: {
          create: {
            exerciseId: press.exerciseId,
            exerciseRevisionId: press.revisionId,
            exerciseNameSnapshot: "Fixture press",
            position: 1,
            plannedSets: 1,
            targetReps: 10,
            restSeconds: 75,
            autoRest: true,
            setLogs: {
              create: {
                setNumber: 1,
                targetReps: 10,
                actualReps: 10,
                weightKg: 7.5,
              },
            },
          },
        },
      },
      select: { id: true },
    });
    const before = (
      await control.query(
        `SELECT jsonb_build_object('version',(SELECT to_jsonb(v) FROM "ProgramVersion" v WHERE id=$1),'slot',(SELECT to_jsonb(w) FROM "WorkoutExercise" w WHERE "workoutDayId"=$2),'sets',(SELECT jsonb_agg(to_jsonb(s)) FROM "SetLog" s)) snapshot`,
        [v1.id, day.id],
      )
    ).rows[0].snapshot;
    await control.query(
      await readFile(`prisma/migrations/${migration}/migration.sql`, "utf8"),
    );
    const after = (
      await control.query(
        `SELECT jsonb_build_object('version',(SELECT to_jsonb(v)-ARRAY['nameSnapshot','weeklySchedule'] FROM "ProgramVersion" v WHERE id=$1),'slot',(SELECT to_jsonb(w)-ARRAY['targetRpe','progressionTarget','coachingNotes','preferPlannedLoad'] FROM "WorkoutExercise" w WHERE "workoutDayId"=$2),'sets',(SELECT jsonb_agg(to_jsonb(s)) FROM "SetLog" s)) snapshot`,
        [v1.id, day.id],
      )
    ).rows[0].snapshot;
    assert.deepEqual(
      after,
      before,
      "Additive migration must preserve all existing version/slot/measurement fields",
    );
    for(const n of migrations.filter(n=>n>migration)) await control.query(await readFile(`prisma/migrations/${n}/migration.sql`,"utf8"));
    const draft = await createProgrammeDraft(db, actor, {
      programId: program.id,
    });
    let doc = draft.document as BuilderDocument;
    assert.equal(doc.days[0].exercises[0].loadTrackingType, null);
    assert.equal(doc.days[0].exercises[0].legacyWeightKg, 7.5);
    const catalog = await builderCatalogue(db, doc),
      hold = catalog.catalogue.find((e) => e.slug === "fixture-hold")!,
      machine = catalog.catalogue.find((e) => e.slug === "fixture-machine")!;
    doc = {
      ...doc,
      name: "Reviewed plan",
      notes: "Programme coaching notes",
      days: [
        {
          ...doc.days[0],
          name: "Renamed Upper",
          exercises: [
            {
              ...doc.days[0].exercises[0],
              targetRpe: 8,
              progressionTarget: "Add load when all sets are controlled",
              coachingNotes: "Keep wrists stable",
              legacyWeightKg: 9.5,
            },
            defaultBuilderSlot(hold),
          ],
        },
      ],
    };
    doc.weeklySchedule = [
      doc.days[0].key,
      null,
      doc.days[0].key,
      null,
      null,
      null,
      null,
    ];
    await saveProgrammeDraft(db, actor, draft.id, 1, doc, trainee.id);
    await assert.rejects(
      saveProgrammeDraft(db, actor, draft.id, 1, doc, trainee.id),
      /changed/,
    );
    await assert.rejects(
      previewProgrammeDraft(db, other, draft.id, 2, true),
      /not found/,
    );
    const preview = await previewProgrammeDraft(db, actor, draft.id, 2, true);
    assert.deepEqual(preview.changes.renamedDays, ["Upper → Renamed Upper"]);
    const result = await publishProgrammeDraft(
      db,
      actor,
      draft.id,
      2,
      preview.token,
    );
    assert.equal(result.versionNumber, 2);
    assert.equal(
      (await publishProgrammeDraft(db, actor, draft.id, 2, preview.token))
        .replayed,
      true,
    );
    assert.equal(
      await db.programVersion.count({ where: { programId: program.id } }),
      2,
    );
    assert.equal(
      (await db.workoutDay.findUniqueOrThrow({ where: { id: day.id } })).name,
      "Upper",
    );
    assert.equal(
      (await db.workoutSession.findUniqueOrThrow({ where: { id: legacy.id } }))
        .programVersionId,
      v1.id,
    );
    assert.equal(
      Number(
        (
          await db.setLog.findFirstOrThrow({
            where: { exerciseSession: { workoutSessionId: legacy.id } },
          })
        ).weightKg,
      ),
      7.5,
    );
    assert.equal(
      (await startWorkout(db, trainee.id, day.id)).id,
      legacy.id,
      "Existing workout resumes after publication",
    );
    await db.workoutSession.update({
      where: { id: legacy.id },
      data: { status: "COMPLETED", completedAt: new Date() },
    });
    const newDay = await db.workoutDay.findFirstOrThrow({
      where: { programVersionId: result.versionId },
    });
    const started = await startWorkout(db, trainee.id, newDay.id);
    const workout = await db.workoutSession.findUniqueOrThrow({
      where: { id: started.id },
      include: {
        exerciseSessions: {
          orderBy: { position: "asc" },
          include: { setLogs: true },
        },
      },
    });
    assert.equal(workout.exerciseSessions[0].targetRpe, 8);
    assert.equal(
      workout.exerciseSessions[0].coachingNotes,
      "Keep wrists stable",
    );
    assert.equal(
      Number(workout.exerciseSessions[0].setLogs[0].weightKg),
      9.5,
      "Explicit builder load overrides previous history",
    );
    assert.equal(workout.exerciseSessions[1].targetDurationSeconds, 30);
    const done = new Date().toISOString();
    const snapshot = {
      id: workout.id,
      programVersionId: workout.programVersionId,
      status: "COMPLETED",
      completedAt: done,
      exercises: workout.exerciseSessions.map((e) => ({
        ...e,
        loadTrackingType: e.loadTrackingTypeSnapshot,
        targetRpe: 1,
        sets: e.setLogs.map((s) => ({
          ...s,
          actualReps: e.measurementType === "DURATION" ? null : 10,
          actualDurationSeconds: e.measurementType === "DURATION" ? 30 : null,
          weightKg: s.weightKg === null ? null : Number(s.weightKg),
          loadValue: s.loadValue === null ? null : Number(s.loadValue),
          completedAt: done,
        })),
      })),
    };
    await db.$transaction((tx) =>
      completeWorkoutSnapshot(tx, trainee.id, workout.id, snapshot),
    );
    assert.equal(
      (
        await db.exerciseSession.findUniqueOrThrow({
          where: { id: workout.exerciseSessions[0].id },
        })
      ).targetRpe,
      8,
      "Old/new clients cannot overwrite server prescription targets",
    );
    const patch = JSON.stringify({
      schemaVersion: 1,
      program: program.slug,
      baseVersion: 2,
      changes: [
        {
          action: "upsert",
          day: newDay.slug,
          exercise: "fixture-press",
          restSeconds: 60,
        },
      ],
    });
    await applyCoachImport(db, trainee.id, patch);
    const v3 = await db.programVersion.findFirstOrThrow({
      where: { programId: program.id },
      orderBy: { versionNumber: "desc" },
      include: { days: { include: { workoutExercises: true } } },
    });
    assert.deepEqual(v3.weeklySchedule, [
      "upper",
      null,
      "upper",
      null,
      null,
      null,
      null,
    ]);
    assert.equal(v3.notes, "Programme coaching notes");
    assert.equal(
      v3.days[0].workoutExercises.find(
        (e) => e.exerciseId === press.exerciseId,
      )!.targetRpe,
      8,
    );
    // Publish a new catalogue classification; historical and retained programme analysis stays pinned.
    await publishLibraryExercise(db, actor, {
      ...input,
      exerciseId: press.exerciseId,
      baseRevisionId: press.revisionId,
      primaryMuscleId: glutes.id,
    });
    const edited = await createProgrammeDraft(db, actor, {
        programId: program.id,
      }),
      pinned = await builderCatalogue(db, edited.document as BuilderDocument);
    assert(
      analyseProgramme(
        edited.document as BuilderDocument,
        pinned.profiles,
        pinned.catalogue,
      ).muscles.some((m) => m.name === "Chest"),
    );
    const retained = await previewProgrammeDraft(
      db,
      actor,
      edited.id,
      1,
      false,
    );
    assert(retained.warnings.some((w) => w.includes("pinned definition")));
    assert(retained.details.visual?.days.flatMap(d=>d.changes).some(c=>c.after?.primaryMuscles.includes("Chest")),"Visual cards must use pinned classifications, not the current catalogue replacement");
    const competing = await createProgrammeDraft(db, actor, {
        programId: program.id,
      }),
      competingPreview = await previewProgrammeDraft(
        db,
        actor,
        competing.id,
        1,
        false,
      );
    await publishProgrammeDraft(db, actor, edited.id, 1, retained.token);
    await assert.rejects(
      publishProgrammeDraft(db, actor, competing.id, 1, competingPreview.token),
      /newer programme/,
    );
    await applyCoachImport(
      db,
      trainee.id,
      JSON.stringify({
        schemaVersion: 1,
        program: program.slug,
        baseVersion: 3,
        changes: [
          {
            action: "upsert",
            day: "upper",
            exercise: "fixture-press",
            restSeconds: 55,
          },
        ],
      }),
    );
    assert.equal(
      (
        await db.programVersion.findFirstOrThrow({
          where: { programId: program.id },
          orderBy: { versionNumber: "desc" },
        })
      ).versionNumber,
      5,
      "Coach updates allocate after an unpublished-to-trainee builder version without overwriting it",
    );
    const pendingRequest = await db.programmeRequest.create({
      data: { userId: second.id },
    });
    const fresh = await createProgrammeDraft(db, actor, {
        traineeId: second.id,
      }),
      freshCatalog = await builderCatalogue(db);
    const pressNow = freshCatalog.catalogue.find(
      (e) => e.id === press.exerciseId,
    )!;
    let next: BuilderDocument = {
      ...(fresh.document as BuilderDocument),
      days: [
        {
          key: randomUUID(),
          slug: "all",
          name: "All",
          exercises: [
            { ...defaultBuilderSlot(pressNow), loadValue: 12 },
            { ...defaultBuilderSlot(machine), loadValue: 8 },
            { ...defaultBuilderSlot(hold), targetRpe: 7 },
          ],
        },
      ],
    };
    const invalid = {
      ...next,
      days: [
        {
          ...next.days[0],
          exercises: [{ ...next.days[0].exercises[1], loadValue: 1.5 }],
        },
      ],
    };
    await saveProgrammeDraft(db, actor, fresh.id, 1, invalid, second.id);
    await assert.rejects(
      previewProgrammeDraft(db, actor, fresh.id, 2, true),
      /whole number/,
    );
    next = {
      ...next,
      weeklySchedule: [next.days[0].key, null, null, null, null, null, null],
    };
    await saveProgrammeDraft(db, actor, fresh.id, 2, next, second.id);
    const ready = await previewProgrammeDraft(db, actor, fresh.id, 3, true);
    await db.exercise.update({
      where: { id: machine.id },
      data: { defaultRestSeconds: 80 },
    });
    await assert.rejects(
      publishProgrammeDraft(db, actor, fresh.id, 3, ready.token),
      /changed after preview/,
    );
    const retry = await previewProgrammeDraft(db, actor, fresh.id, 3, true),
      freshResult = await publishProgrammeDraft(
        db,
        actor,
        fresh.id,
        3,
        retry.token,
      );
    assert.equal(
      (
        await db.programmeRequest.findUniqueOrThrow({
          where: { id: pendingRequest.id },
        })
      ).status,
      "COMPLETED",
    );
    assert.equal(
      (
        await db.workoutProgram.findUniqueOrThrow({
          where: { id: freshResult.programId! },
        })
      ).programmeRequestId,
      pendingRequest.id,
    );
    const freshDay = await db.workoutDay.findFirstOrThrow({
        where: { programVersionId: freshResult.versionId },
      }),
      active = await startWorkout(db, second.id, freshDay.id);
    const activeExercises = await db.exerciseSession.findMany({
      where: { workoutSessionId: active.id },
      include: { setLogs: true },
    });
    assert.equal(
      Number(
        activeExercises.find((e) => e.exerciseId === machine.id)!.setLogs[0]
          .loadValue,
      ),
      8,
    );
    assert.equal(
      activeExercises.find((e) => e.exerciseId === hold.id)!
        .targetDurationSeconds,
      30,
    );
    const copy = await createProgrammeDraft(db, actor, {
      programId: freshResult.programId!,
      duplicate: true,
    });
    assert.equal(copy.traineeId, null);
    assert.notEqual((copy.document as BuilderDocument).slug, next.slug);
    await archiveProgrammeDraft(db, actor, copy.id, 1);
    const current = await db.workoutProgram.findUniqueOrThrow({
      where: { id: freshResult.programId! },
    });
    await archiveProgramme(
      db,
      actor,
      current.id,
      current.updatedAt.toISOString(),
    );
    assert.equal(
      (await startWorkout(db, second.id, freshDay.id)).id,
      active.id,
    );
    assert.equal(
      (await db.appSettings.findUniqueOrThrow({ where: { userId: second.id } }))
        .activeProgramId,
      null,
    );
    await activateBuilderProgramme(
      db,
      actor,
      current.id,
      freshResult.versionId,
    );
    assert.equal(
      (await db.appSettings.findUniqueOrThrow({ where: { userId: second.id } }))
        .activeProgramId,
      current.id,
    );
    const context = await exportAiCoachingContext(db, actor, second.id);
    assert(
      !JSON.stringify(context.context).includes(second.email),
      "Structured context must not export trainee email",
    );
    assert.equal(context.context.profileSource,"missing profile row; no personal data inferred");
    assert.equal(context.readiness.readyForGeneration,false);
    assert.equal(context.context.profile.goal,null);
    assert.deepEqual((await getCoachingProfile(db,actor,second.id)).value,emptyCoachingProfile);
    await saveCoachingProfile(db,actor,second.id,{...emptyCoachingProfile,goal:"BUILD_MUSCLE",experience:"EXPERIENCED",trainingDaysPerWeek:4,sessionLengthMinutes:75,limitationsStatus:"NONE",adminCoachingNotes:"Keep established capacity"},null);
    const stored=await db.onboardingProfile.findUniqueOrThrow({where:{userId:second.id}});
    assert.equal(stored.completedAt,null,"Admin capture must not complete onboarding");
    assert.equal(stored.coachingUpdatedById,actor.id);
    await assert.rejects(()=>saveCoachingProfile(db,actor,second.id,emptyCoachingProfile,null),/changed/);
    const proposal = JSON.stringify({
      schemaVersion: 1,
      operation: "programme-draft",
      programme: { name: "AI proposal", slug: "external-ai-proposal" },
      days: [
        {
          slug: "upper",
          name: "Upper",
          exercises: [
            {
              exerciseId: machine.id,
              exerciseRevisionId: machine.revisionId,
              measurementType: "REPETITIONS",
              sets: 3,
              targetReps: 12,
              load: { type: "machineLevel", value: 8 },
              restSeconds: 60,
              autoRest: true,
            },
          ],
        },
      ],
    });
    const counts = [
      await db.workoutProgram.count(),
      await db.programVersion.count(),
      await db.workoutSession.count(),
    ];
    const imported = await importAiCoachingDraft(
      db,
      actor,
      second.id,
      proposal,
    );
    const repeated = await importAiCoachingDraft(
      db,
      actor,
      second.id,
      proposal,
    );
    assert.equal(imported.draftId, repeated.draftId);
    assert(repeated.reused);
    const importedDraft = await db.programmeDraft.findUniqueOrThrow({
      where: { id: imported.draftId },
    });
    assert.equal(importedDraft.authorId, actor.id);
    assert.equal(importedDraft.traineeId, second.id);
    assert.equal(importedDraft.publishedAt, null);
    assert.equal(importedDraft.activate, false);
    assert.deepEqual(
      [
        await db.workoutProgram.count(),
        await db.programVersion.count(),
        await db.workoutSession.count(),
      ],
      counts,
      "External AI import must create only a draft",
    );
    const reviewContext=await exportAiCoachingContext(db,actor,second.id,"review");
    assert(reviewContext.context.weeklyReview?.report.includes("RECENT COMPARABLE HISTORY"));
    assert(!reviewContext.context.weeklyReview?.report.includes("VICGYM_IMPORT"),"Unified review uses one output schema");
    const reviewProposal=JSON.parse(proposal); reviewProposal.programme.slug=current.slug;
    const reviewOptions={mode:"review" as const,baseVersionId:freshResult.versionId};
    const reviewDraft=await importAiCoachingDraft(db,actor,second.id,JSON.stringify(reviewProposal),reviewOptions);
    const reviewStored=await db.programmeDraft.findUniqueOrThrow({where:{id:reviewDraft.draftId}});
    assert.equal(reviewStored.programId,current.id); assert.equal(reviewStored.baseVersionId,freshResult.versionId);assert.equal(reviewStored.activate,false);
    assert.equal((await importAiCoachingDraft(db,actor,second.id,JSON.stringify(reviewProposal),reviewOptions)).draftId,reviewDraft.draftId);
    await assert.rejects(()=>importAiCoachingDraft(db,actor,second.id,JSON.stringify(reviewProposal),{mode:"review",baseVersionId:randomUUID()}),/changed/);
    const profileInput=(await getCoachingProfile(db,actor,second.id)).value;
    await saveCoachingProfile(db,actor,second.id,{...profileInput,excludedExerciseIds:[machine.id]},stored.updatedAt.toISOString());
    await assert.rejects(()=>importAiCoachingDraft(db,actor,second.id,proposal),/unknown, archived/);
    await assert.rejects(()=>previewProgrammeDraft(db,actor,reviewDraft.draftId,reviewStored.revision,false),/restrictions/);
    const restricted=await exportAiCoachingContext(db,actor,second.id);
    assert(!restricted.context.catalogue.some(e=>e.exerciseId===machine.id));
    assert.deepEqual([await db.workoutProgram.count(),await db.programVersion.count(),await db.workoutSession.count()],counts,"Profile and review drafts must preserve programme versions, assignments and history");
    const latestProfile=await getCoachingProfile(db,actor,second.id);
    await saveCoachingProfile(db,actor,second.id,{...latestProfile.value,excludedExerciseIds:[]},latestProfile.updatedAt);
    const baseline=await db.programVersion.findUniqueOrThrow({where:{id:freshResult.versionId},include:{days:{include:{workoutExercises:true}}}});
    const historyBefore=await control.query(`SELECT jsonb_build_object('sessions',(SELECT jsonb_agg(to_jsonb(w) ORDER BY id) FROM "WorkoutSession" w),'exercises',(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM "ExerciseSession" e),'sets',(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM "SetLog" s)) snapshot`);
    const structure={...reviewProposal,programme:{...reviewProposal.programme,name:"AI restructured strength",notes:"Preserve capacity; justified structure fixture"},weeklySchedule:["recovery-strength",null,"all",null,"all",null,null],days:[
      {slug:"recovery-strength",name:"New recovery strength",exercises:[{exerciseId:hold.id,exerciseRevisionId:hold.revisionId,measurementType:"DURATION",sets:2,targetDurationSeconds:45,load:null,restSeconds:60,autoRest:true}]},
      {dayId:freshDay.id,slug:"all",name:"Renamed full body",exercises:[{...reviewProposal.days[0].exercises[0],sets:4,restSeconds:75,targetRpe:8,progressionTarget:"Known selector increment only",coachingNotes:"Maintain technique"},{exerciseId:pressNow.id,exerciseRevisionId:pressNow.revisionId,measurementType:"REPETITIONS",sets:3,targetReps:10,load:null,restSeconds:90,autoRest:false}]}
    ]};
    const complete=await importAiCoachingDraft(db,actor,second.id,JSON.stringify(structure),reviewOptions);
    const completeDoc=(await db.programmeDraft.findUniqueOrThrow({where:{id:complete.draftId}})).document as BuilderDocument;
    assert.equal(completeDoc.days[1].key,freshDay.id,"Renames preserve the existing day key and slug");
    await assert.rejects(()=>previewProgrammeDraft(db,actor,complete.draftId,complete.revision,true,randomUUID()),/active programme changed/);
    const completePreview=await previewProgrammeDraft(db,actor,complete.draftId,complete.revision,true,freshResult.versionId);
    assert.equal(completePreview.details.visual?.name,"AI restructured strength");
    assert(completePreview.details.visual?.days.some(d=>d.kind==="renamed"));
    for(const category of ["Programme renamed","Day renamed","Added day","Day reordered","Exercise reordered","Changed in","Removed from","Weekly schedule"])assert(completePreview.details.changes.some(c=>c.includes(category)),`Preview must include ${category}`);
    await assert.rejects(()=>publishProgrammeDraft(db,actor,complete.draftId,complete.revision,randomUUID()),/fresh publication preview/);
    const publishedComplete=await publishProgrammeDraft(db,actor,complete.draftId,complete.revision,completePreview.token);
    assert.equal(publishedComplete.programId,current.id);
    const restructured=await db.programVersion.findUniqueOrThrow({where:{id:publishedComplete.versionId},include:{days:{orderBy:{rotationOrder:"asc"},include:{workoutExercises:{orderBy:{position:"asc"}}}}}});
    assert.equal(restructured.nameSnapshot,"AI restructured strength");assert.deepEqual(restructured.weeklySchedule,structure.weeklySchedule);
    assert.equal(restructured.days[1].slug,"all");assert.equal(restructured.days[1].name,"Renamed full body");assert.equal(restructured.days[1].workoutExercises[0].sets,4);
    assert.deepEqual(await db.programVersion.findUniqueOrThrow({where:{id:freshResult.versionId},include:{days:{include:{workoutExercises:true}}}}),baseline,"Published source version is immutable");
    assert.deepEqual((await control.query(`SELECT jsonb_build_object('sessions',(SELECT jsonb_agg(to_jsonb(w) ORDER BY id) FROM "WorkoutSession" w),'exercises',(SELECT jsonb_agg(to_jsonb(e) ORDER BY id) FROM "ExerciseSession" e),'sets',(SELECT jsonb_agg(to_jsonb(s) ORDER BY id) FROM "SetLog" s)) snapshot`)).rows,historyBefore.rows,"Publication must preserve active and historical workouts exactly");
    const removeDayProposal={...structure,weeklySchedule:null,days:[{...structure.days[1],dayId:restructured.days[1].id}]};
    const removed=await importAiCoachingDraft(db,actor,second.id,JSON.stringify(removeDayProposal),{mode:"review",baseVersionId:publishedComplete.versionId});
    const removedPreview=await previewProgrammeDraft(db,actor,removed.draftId,removed.revision,false,publishedComplete.versionId);
    assert(removedPreview.details.changes.some(c=>c.includes("Removed day")));
    assert(removedPreview.details.visual?.days.some(d=>d.kind==="removed"&&d.changes.every(c=>c.kind==="removed")),"Removed workout days retain their previous exercise cards");
    await publishProgrammeDraft(db,actor,removed.draftId,removed.revision,removedPreview.token);
    await assert.rejects(()=>importAiCoachingDraft(db,actor,second.id,JSON.stringify(removeDayProposal),{mode:"review",baseVersionId:publishedComplete.versionId}),/newer programme version/);
    console.log(
      "Verified complete AI restructuring/publication, day identity preservation, all-change previews, removal/reordering, stale approval rejection and exact immutable workout preservation; populated additive migrations, missing-profile capture, optimistic coaching edits, restricted catalogue filtering, same-programme review drafts and stale-base rejection; private optimistic drafts; creation, editing, duplication, archival and assignment; immutable versions and pins; publication idempotency and conflicts; explicit loads, machine levels, duration and RPE targets; coach-import preservation; historical classifications; active workout continuation and old/new offline completion compatibility.",
    );
  } finally {
    await db.$disconnect();
    await control.query(`DROP SCHEMA "${schema}" CASCADE`);
    await control.end();
  }
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
