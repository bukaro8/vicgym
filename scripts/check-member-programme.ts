import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "../src/generated/prisma/client";
import { getActiveProgramme } from "../src/server/active-programme";
import { exportAiCoachingContext } from "../src/server/ai-coaching";
import {
  changeMemberProgramme,
  memberAction,
} from "../src/server/member-programme";
import { memberPreferences } from "../src/server/member-preferences";
import { prepareTrainingInsights } from "../src/server/training-insights";
import { readTrainingSettings } from "../src/lib/training-config";
import type { OfflineExercise } from "../src/lib/offline-types";
import { startWorkout } from "../src/server/workouts";
import { replayOfflineMutations } from "../src/server/sync";
import type { AuthenticatedUser } from "../src/lib/authorization";

export async function checkMemberProgramme(
  db: PrismaClient,
  admin: AuthenticatedUser,
  other: AuthenticatedUser,
) {
  const member = await db.user.create({
    data: { email: "member@example.invalid" },
  });
  const source = await db.exercise.findUniqueOrThrow({
    where: { slug: "seated-leg-curl" },
  });
  const replacement = await db.exercise.findUniqueOrThrow({
    where: { slug: "single-leg-seated-leg-curl" },
  });
  const second = await db.exercise.findUniqueOrThrow({
    where: { slug: "lat-pulldown" },
  });
  const program = await db.workoutProgram.create({
    data: {
      userId: member.id,
      name: "My plan",
      slug: "my-plan",
      status: "ACTIVE",
    },
  });
  const schedule = ["a", null, "b", null, null, null, null];
  const version = await db.programVersion.create({
    data: {
      programId: program.id,
      versionNumber: 1,
      source: "MANUAL",
      weeklySchedule: schedule,
      days: {
        create: ["a", "b"].map((slug, index) => ({
          slug,
          name: slug,
          rotationOrder: index + 1,
          workoutExercises: {
            create: [source, second].map((exercise, i) => ({
              exerciseId: exercise.id,
              exerciseRevisionId: exercise.currentRevisionId,
              position: i + 1,
              sets: 2,
              targetReps: 10,
              restSeconds: 60,
              plannedLoadValue: 9,
              loadTrackingTypeSnapshot: exercise.loadTrackingType,
              loadEntryModeSnapshot: exercise.loadEntryMode,
            })),
          },
        })),
      },
    },
  });
  await db.workoutProgram.update({
    where: { id: program.id },
    data: { activeVersionId: version.id },
  });
  await db.appSettings.create({
    data: { userId: member.id, activeProgramId: program.id },
  });
  const before = await getActiveProgramme(db, member.id);
  const otherPlan = await getActiveProgramme(db, other.id);
  const started = await startWorkout(
    db,
    member.id,
    before!.activeVersion!.days[0].id,
  );
  const readWorkout = () =>
    db.workoutSession.findUniqueOrThrow({
      where: { id: started.id },
      include: {
        exerciseSessions: {
          orderBy: { position: "asc" },
          include: { setLogs: { orderBy: { setNumber: "asc" } } },
        },
      },
    });
  const offline = await readWorkout();
  const options = await changeMemberProgramme(db, member, {
    action: "options",
    versionId: version.id,
    daySlug: "a",
    exerciseId: source.id,
  });
  assert.equal(options.days?.length, 2);
  assert(
    options.alternatives?.some((e) => e.id === replacement.id && e.similar),
  );
  assert(!options.alternatives?.some((e) => e.id === second.id));
  const input = memberAction.parse({
    action: "apply",
    versionId: version.id,
    daySlug: "a",
    exerciseId: source.id,
    allDays: true,
    reason: "Personal preference",
    exclude: true,
    confirmation: "CHANGE_FUTURE_WORKOUTS",
    replacement: {
      exerciseId: replacement.id,
      revisionId: replacement.currentRevisionId,
      sets: 3,
      target: 8,
      loadValue: null,
      restSeconds: 75,
    },
  });
  await assert.rejects(
    () => changeMemberProgramme(db, admin, input),
    /Member account/,
  );
  await assert.rejects(
    () => changeMemberProgramme(db, other, input),
    /active plan changed/,
  );
  assert(!memberAction.safeParse({ ...input, userId: other.id }).success);
  assert(!memberAction.safeParse({ ...input, confirmation: null }).success);
  await changeMemberProgramme(db, member, input);
  await assert.rejects(
    () => changeMemberProgramme(db, member, input),
    /active plan changed/,
  );
  const active = (await getActiveProgramme(db, member.id))!.activeVersion!;
  assert.equal(active.versionNumber, 2);
  assert.deepEqual(active.weeklySchedule, schedule);
  for (const day of active.days) {
    const item = day.workoutExercises[0];
    assert.equal(item.exerciseRevisionId, replacement.currentRevisionId);
    assert.equal(item.plannedLoadValue, null);
    assert.equal(item.plannedWeightKg, null);
    assert.equal(item.sets, 3);
    assert.equal(item.targetReps, 8);
    assert.equal(item.restSeconds, 75);
  }
  assert.deepEqual(await getActiveProgramme(db, other.id), otherPlan);
  assert.deepEqual(await readWorkout(), offline);
  const refreshed = await changeMemberProgramme(db, member, {
    action: "options", workoutId: started.id, versionId: version.id,
    daySlug: "a", exerciseId: second.id,
  });
  assert.equal(refreshed.activeVersionId, active.id);
  const secondEdit = memberAction.parse({
    ...input, workoutId: started.id, exerciseId: second.id, allDays: false,
    replacement: null, exclude: false,
  });
  await assert.rejects(() => changeMemberProgramme(db, member, secondEdit), /active plan changed/);
  const secondSaved = await changeMemberProgramme(db, member, memberAction.parse({
    ...secondEdit, versionId: refreshed.activeVersionId,
  }));
  assert.equal(secondSaved.versionNumber, 3);
  assert.deepEqual(await readWorkout(), offline);
  assert.equal(
    await db.workoutExercise.count({
      where: {
        workoutDay: { programVersionId: version.id },
        exerciseId: source.id,
      },
    }),
    2,
  );
  const context = (
    await exportAiCoachingContext(db, admin, member.id, "review")
  ).context;
  assert(!context.catalogue.some((e) => e.exerciseId === source.id));
  assert.equal(
    context.memberExercisePreferences[0].reason,
    "Personal preference",
  );
  const preference = (await memberPreferences(db, member.id)).preferences[0];
  await changeMemberProgramme(db, member, {
    action: "allow",
    exerciseId: source.id,
    changedAt: preference.changedAt,
  });
  assert.deepEqual((await memberPreferences(db, member.id)).excluded, []);
  const completedAt = new Date().toISOString();
  const mutation = {
    id: randomUUID(),
    sequence: 1,
    type: "COMPLETE_WORKOUT" as const,
    sessionId: started.id,
    targetId: started.id,
    createdAt: completedAt,
    attempts: 0,
    lastError: null,
    payload: {
      snapshot: {
        id: started.id,
        programVersionId: version.id,
        status: "COMPLETED",
        completedAt,
        exercises: offline.exerciseSessions.map((e) => ({
          id: e.id,
          exerciseId: e.exerciseId,
          exerciseRevisionId: e.exerciseRevisionId,
          position: e.position,
          plannedSets: e.plannedSets,
          targetReps: e.targetReps,
          restSeconds: e.restSeconds,
          autoRest: e.autoRest,
          loadTrackingType: e.loadTrackingTypeSnapshot,
          sets: e.setLogs.map((s) => ({
            id: s.id,
            setNumber: s.setNumber,
            targetReps: s.targetReps,
            actualReps: 10,
            weightKg: null,
            loadValue: 9,
            loadTrackingType: e.loadTrackingTypeSnapshot,
            completedAt,
            observation: { kind: "WORKING", rir: 2, discomfort: "NONE" },
          })),
        })),
      },
    },
  };
  const [result] = await replayOfflineMutations(db, member.id, [mutation]);
  assert.equal(result.status, "applied", JSON.stringify(result));
  assert.equal(
    (await replayOfflineMutations(db, member.id, [mutation]))[0].status,
    "duplicate",
  );
  const historical = await readWorkout();
  assert.equal(historical.status, "COMPLETED");
  assert.deepEqual(
    historical.exerciseSessions[0].setLogs[0].trainingObservation,
    { kind: "WORKING", rir: 2, discomfort: "NONE" },
  );
  await changeMemberProgramme(
    db,
    member,
    memberAction.parse({
      ...input,
      versionId: secondSaved.activeVersionId,
      daySlug: "b",
      exerciseId: replacement.id,
      allDays: false,
      replacement: null,
      exclude: false,
    }),
  );
  const removed = (await getActiveProgramme(db, member.id))!.activeVersion!;
  assert.deepEqual(
    removed.days.map((d) => d.workoutExercises.length),
    [1, 1],
  );
  assert.deepEqual(await readWorkout(), historical);
  // Replay observations from completed workouts through the same service used by the PWA.
  const slot = removed.days[0].workoutExercises[0];
  const trainingSettings = readTrainingSettings({
    exercises: [
      {
        exerciseId: slot.exerciseId,
        revisionId: slot.exerciseRevisionId,
        minReps: 8,
        maxReps: 12,
        pattern: "STRAIGHT",
        loads: [7, 9, 10],
      },
    ],
  });
  await db.appSettings.update({
    where: { userId: member.id },
    data: { trainingSettings },
  });
  for (const offset of [7, 5, 3]) {
    const historicalDay = offset === 7 ? active.days[0] : removed.days[0];
    const startedAt = new Date(Date.now() - offset * 86400000);
    const endedAt = new Date(startedAt.getTime() + 300000);
    await db.workoutSession.create({
      data: {
        userId: member.id,
        programVersionId: historicalDay.programVersionId,
        workoutDayId: historicalDay.id,
        workoutDayNameSnapshot: historicalDay.name,
        status: "COMPLETED",
        startedAt,
        completedAt: endedAt,
        exerciseSessions: {
          create: {
            exerciseId: slot.exerciseId,
            exerciseRevisionId: slot.exerciseRevisionId,
            position: slot.position,
            exerciseNameSnapshot: slot.exercise.name,
            plannedSets: slot.sets,
            targetReps: 12,
            restSeconds: slot.restSeconds,
            autoRest: true,
            loadTrackingTypeSnapshot: slot.loadTrackingTypeSnapshot,
            loadEntryModeSnapshot: slot.loadEntryModeSnapshot,
            setLogs: {
              create: Array.from(
                { length: slot.sets },
                (_, index) => index + 1,
              ).map((setNumber) => ({
                setNumber,
                targetReps: 12,
                actualReps: 12,
                loadValue: 9,
                loadTrackingType: slot.loadTrackingTypeSnapshot,
                effort: "MODERATE",
                completedAt: endedAt,
                trainingObservation: {
                  kind: "WORKING",
                  rir: 2,
                  discomfort: "NONE",
                },
              })),
            },
          },
        },
      },
    });
  }
  const target = {
    exerciseId: slot.exerciseId,
    exerciseRevisionId: slot.exerciseRevisionId,
    loadTrackingType: slot.loadTrackingTypeSnapshot,
    loadEntryMode: slot.loadEntryModeSnapshot,
    measurementType: slot.measurementType,
    position: slot.position,
    plannedSets: slot.sets,
    restSeconds: slot.restSeconds,
  } as OfflineExercise;
  await prepareTrainingInsights(db, member.id, [target], trainingSettings);
  assert.equal(target.progression?.sets[0].load, 10);
  assert.equal(target.progression?.exposures, 3);
  assert.equal(target.progression?.sets[0].category, "weight");
  assert.equal(
    memberAction.safeParse({
      action: "progression",
      exerciseId: slot.exerciseId,
      daySlug: removed.days[1].slug,
      versionId: removed.id,
      confirmation: "CHANGE_FUTURE_WORKOUTS",
    }).success,
    false,
  );
  assert.deepEqual(await readWorkout(), historical);
  assert.equal(
    (await getActiveProgramme(db, member.id))?.activeVersionId,
    removed.id,
  );
  const currentWorkout = await startWorkout(db, member.id, removed.days[0].id);
  const currentSlot = await db.exerciseSession.findFirstOrThrow({
    where: { workoutSessionId: currentWorkout.id, exerciseId: replacement.id },
    include: { setLogs: { orderBy: { setNumber: "asc" } } },
  });
  assert.equal(Number(currentSlot.setLogs[0].loadValue), 9, "Carry comparable working load into the next workout");
  assert.equal(currentSlot.targetReps, 8, "Keep the original prescription");
  const currentChange = {
    ...input, workoutId: currentWorkout.id, versionId: removed.id,
    exerciseId: replacement.id, currentExerciseSessionId: currentSlot.id,
    allDays: false, exclude: false,
    replacement: { exerciseId: source.id, revisionId: source.currentRevisionId, sets: 3, target: 8, loadValue: null, restSeconds: 75 },
  };
  const currentSaved = await changeMemberProgramme(db, member, memberAction.parse(currentChange));
  assert.equal(currentSaved.currentExercise?.exerciseId, source.id);
  assert.equal(currentSaved.currentExercise?.sets[0].loadValue, null);
  assert.notEqual(currentSaved.currentExercise?.sets[0].id, currentSlot.setLogs[0].id);
  assert.equal((await db.workoutSession.findUniqueOrThrow({ where:{id:currentWorkout.id} })).programVersionId, removed.id);
  assert.deepEqual(await readWorkout(), historical);
  console.log(
    "Verified three-exposure replay and no supported programme publication action for recommendations.",
  );
  console.log(
    "Verified member-only replacements, scoped removal, coaching exclusions, immutable history and offline replay.",
  );
}
