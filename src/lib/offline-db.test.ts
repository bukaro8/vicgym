import "fake-indexeddb/auto";
import { analyseTraining } from "./training-performance";
import { claimTrainingAchievement, prepareOfflineWorkout } from "./offline-db";
import { refreshWorkoutMedia } from "./workout-media";
import { updateOfflineWorkout } from "./offline-db";
import { queueWorkoutCompletion } from "@/lib/offline-db";

import { beforeEach, describe, expect, it, vi } from "vitest";

import { clearPrivateOfflineData, configureOfflineOwner, getOfflineOutbox, getOfflineTimer, getOfflineWorkout, putOfflineTimer, putOfflineWorkout, queueOfflineMutation, recordCompletionReceipt } from "@/lib/offline-db";
import type { OfflineTimer, OfflineWorkout } from "@/lib/offline-types";
import { addExerciseLocally, finishWorkoutLocally, saveSetLocally, startCardioLocally, stopCardioLocally, updateTimerLocally } from "@/lib/offline-workout";

const workout: OfflineWorkout = { schemaVersion: 1, id: "session-1", programId: "program-1", programSlug: "demo-upper-lower", programName: "Demo Upper/Lower", programVersionId: "version-1", programVersionNumber: 1, workoutDayId: "day-1", workoutDaySlug: "upper-a", status: "IN_PROGRESS", workoutDayName: "Demo Upper A", startedAt: "2026-08-31T09:00:00.000Z", completedAt: null, currentExerciseId: "exercise-session-1", updatedAt: "2026-08-31T09:00:00.000Z", exercises: [{ id: "exercise-session-1", exerciseId: "exercise-1", slug: "chest-press", name: "Chest Press", position: 1, plannedSets: 3, targetReps: 12, restSeconds: 120, autoRest: true, equipmentName: "Chest Press", imagePath: "/media/equipment/chest-press-1280.webp", sets: [{ id: "set-1", setNumber: 1, targetReps: 12, actualReps: 12, weightKg: 30, completedAt: null }] }] };

describe("offline database", () => {
  beforeEach(async () => { vi.restoreAllMocks(); configureOfflineOwner("test-user"); await clearPrivateOfflineData(); });

  it("refreshes stale media while retaining pending sets, revision pins and outbox", async () => {
    const local = structuredClone(workout);
    local.exercises[0].exerciseRevisionId = "historical-revision";
    await putOfflineWorkout(local);
    await queueOfflineMutation({ type: "UPSERT_SET", sessionId: workout.id, targetId: "set-1", payload: { actualReps: 12 } });
    const queue = await getOfflineOutbox();
    const server = structuredClone(workout);
    server.exercises[0].imagePath = "https://res.cloudinary.com/demo/image/upload/v1/current.webp";
    server.exercises[0].sets = [];
    await updateOfflineWorkout(workout.id, current => refreshWorkoutMedia(current, server));
    const updated = (await getOfflineWorkout(workout.id))!;
    expect(updated.exercises[0]).toEqual({ ...local.exercises[0], imagePath: server.exercises[0].imagePath });
    expect(await getOfflineOutbox()).toEqual(queue);
    const completed = { ...local, status: "COMPLETED" as const };
    expect(refreshWorkoutMedia(completed, server)).toBe(completed);
  });

  it.each(["MACHINE_LEVEL", "KILOGRAM", "BODYWEIGHT", "REPS_ONLY"] as const)("queues effort and includes it in completion for %s", async (type) => {
    const local = structuredClone(workout); local.exercises[0].loadTrackingType = type;
    await putOfflineWorkout(local);
    await saveSetLocally({ sessionId: workout.id, exerciseSessionId: "exercise-session-1", setId: "set-1", actualReps: 12, loadValue: null, completed: true, effort: "MODERATE" });
    expect((await getOfflineOutbox()).find((item) => item.type === "UPSERT_SET")?.payload.effort).toBe("MODERATE");
    await queueWorkoutCompletion(workout.id);
    const completion = (await getOfflineOutbox()).find((item) => item.type === "COMPLETE_WORKOUT");
    expect(completion?.payload.snapshot).toMatchObject({ exercises: [{ sets: [{ effort: "MODERATE" }] }] });
  });

  it("keeps offline workouts and mutation queues isolated by authenticated user", async () => {
    configureOfflineOwner("user-a"); await putOfflineWorkout(workout); await queueOfflineMutation({ type: "UPSERT_SET", sessionId: workout.id, targetId: "set-1", payload: { actualReps: 12 } });
    configureOfflineOwner("user-b"); expect(await getOfflineWorkout(workout.id)).toBeNull(); expect(await getOfflineOutbox()).toEqual([]);
    await putOfflineWorkout({ ...workout, workoutDayName: "User B workout" });
    configureOfflineOwner("user-a"); expect((await getOfflineWorkout(workout.id))?.workoutDayName).toBe("Demo Upper A"); expect(await getOfflineOutbox()).toHaveLength(1); await clearPrivateOfflineData();
    configureOfflineOwner("user-b"); await clearPrivateOfflineData();
  });

  it("persists workout snapshots and keeps outbox mutations in deterministic order", async () => {
    await putOfflineWorkout(workout);
    await queueOfflineMutation({ id: "mutation-b", type: "UPSERT_SET", sessionId: workout.id, targetId: "set-1", payload: { actualReps: 12 } });
    await queueOfflineMutation({ id: "mutation-a", type: "FINISH_WORKOUT", sessionId: workout.id, targetId: workout.id, payload: { completedAt: "2026-08-31T10:00:00.000Z" } });
    expect(await getOfflineWorkout(workout.id)).toEqual(workout);
    expect((await getOfflineOutbox()).map((item) => [item.id, item.sequence])).toEqual([["mutation-b", 1], ["mutation-a", 2]]);
  });
  it("freezes a durable completion snapshot once across concurrent finish clicks", async () => {
    await putOfflineWorkout(workout);
    const times = await Promise.all([finishWorkoutLocally(workout.id), finishWorkoutLocally(workout.id)]);
    expect(times[0]).toBe(times[1]);
    const outbox = await getOfflineOutbox();
    expect(outbox.filter((item) => item.type === "COMPLETE_WORKOUT")).toHaveLength(1);
    expect(outbox[0].payload.snapshot).toMatchObject({ id: workout.id, status: "COMPLETED", exercises: workout.exercises });
    await expect(saveSetLocally({ sessionId: workout.id, exerciseSessionId: "exercise-session-1", setId: "set-1", actualReps: 12, loadValue: 30, completed: true })).rejects.toThrow("already finished");
  });
  it("records a session-specific completion receipt without removing another workout's pending data", async () => {
    await putOfflineWorkout(workout);
    await queueOfflineMutation({ type: "UPSERT_SET", sessionId: "other-session", targetId: "other-set", payload: { actualReps: 10 } });
    await finishWorkoutLocally(workout.id);
    const completion = (await getOfflineOutbox()).find((item) => item.type === "COMPLETE_WORKOUT")!;
    await recordCompletionReceipt(completion);
    expect(await getOfflineWorkout(workout.id)).toMatchObject({ completionReceiptId: completion.id });
    expect((await getOfflineOutbox()).map((item) => item.sessionId)).toEqual(["other-session"]);
  });

  it("preserves exact paused milliseconds across reloads", async () => {
    const now = new Date("2026-08-31T09:00:30.250Z").getTime(); vi.spyOn(Date, "now").mockReturnValue(now);
    const timer: OfflineTimer = { id: "timer-1", sessionId: workout.id, setLogId: "set-1", status: "RUNNING", configuredSeconds: 120, startedAt: "2026-08-31T09:00:00.000Z", endsAt: new Date(now + 89_750).toISOString(), pausedAt: null, pausedRemainingMs: null, exerciseName: "Chest Press", completedSetNumber: 1, nextSetId: null, updatedAt: "2026-08-31T09:00:00.000Z" };
    await putOfflineTimer(timer); await updateTimerLocally("different-session", "PAUSE");
    expect(await getOfflineTimer()).toMatchObject({ status: "PAUSED", endsAt: null, pausedRemainingMs: 89_750 });
    expect((await getOfflineOutbox())[0]).toMatchObject({ type: "UPSERT_TIMER", sessionId: workout.id, targetId: timer.id });
  });

  it("binds a new rest timer and its queued mutations to the workout that owns the set", async () => {
    await putOfflineWorkout(workout);
    const result = await saveSetLocally({ sessionId: workout.id, exerciseSessionId: "exercise-session-1", setId: "set-1", actualReps: 12, loadValue: 30, notes: "  Hard final reps  ", completed: true });

    expect(result.timer).toMatchObject({ sessionId: workout.id, setLogId: "set-1" });
    expect(result.set.notes).toBe("Hard final reps");
    expect(await getOfflineTimer()).toMatchObject({ sessionId: workout.id, setLogId: "set-1" });
    const outbox = await getOfflineOutbox();
    expect(outbox[0]).toMatchObject({ type: "UPSERT_SET", payload: { notes: "Hard final reps" } });
    expect(outbox.map((item) => [item.type, item.sessionId])).toEqual([
      ["UPSERT_SET", workout.id],
      ["UPSERT_TIMER", workout.id],
    ]);
  });

  it("rejects a fractional machine selector level before it enters the sync queue", async () => {
    const machineWorkout: OfflineWorkout = { ...workout, exercises: workout.exercises.map((exercise) => ({ ...exercise, loadTrackingType: "MACHINE_LEVEL", loadEntryMode: "STACK_TOTAL", sets: exercise.sets.map((set) => ({ ...set, loadTrackingType: "MACHINE_LEVEL", loadEntryMode: "STACK_TOTAL", loadValue: null, weightKg: null })) })) };
    await putOfflineWorkout(machineWorkout);
    await expect(saveSetLocally({ sessionId: workout.id, exerciseSessionId: "exercise-session-1", setId: "set-1", actualReps: 12, loadValue: 8.5, completed: true })).rejects.toThrow("Machine level must be a whole number");
    expect(await getOfflineOutbox()).toEqual([]);
  });

  it("stores cardio as a timestamp counter and queues start then stop in order", async () => {
    await putOfflineWorkout({ ...workout, cardioPlanned: true, cardioStartedAt: null, cardioStoppedAt: null, cardioDurationSeconds: 0 });
    await startCardioLocally(workout.id, new Date("2026-09-05T09:00:00.000Z"));
    await stopCardioLocally(workout.id, new Date("2026-09-05T09:12:34.900Z"));
    expect(await getOfflineWorkout(workout.id)).toMatchObject({ cardioStartedAt: "2026-09-05T09:00:00.000Z", cardioStoppedAt: "2026-09-05T09:12:34.900Z", cardioDurationSeconds: 754 });
    expect((await getOfflineOutbox()).map((item) => [item.type, item.payload.action])).toEqual([["UPDATE_CARDIO", "START"], ["UPDATE_CARDIO", "STOP"]]);
  });

  it("adds an ad-hoc catalogue exercise locally before queuing its server creation", async () => {
    await putOfflineWorkout(workout);
    const created = await addExerciseLocally(workout.id, { exerciseId: "exercise-2", slug: "one-arm-dumbbell-row", name: "One-arm Dumbbell Row", defaultTargetReps: 12, loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL", equipmentName: "Dumbbells", imagePath: "/media/exercises/row.webp" });
    expect(created).toMatchObject({ exerciseId: "exercise-2", position: 2, plannedSets: 3, targetReps: 12, restSeconds: 90, autoRest: true, isAdHoc: true, loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL" });
    expect(created.sets).toHaveLength(3);
    expect(await getOfflineWorkout(workout.id)).toMatchObject({ currentExerciseId: created.id, exercises: [expect.anything(), expect.objectContaining({ id: created.id, isAdHoc: true })] });
    expect((await getOfflineOutbox())[0]).toMatchObject({ type: "ADD_EXERCISE", sessionId: workout.id, targetId: created.id, payload: { exerciseId: "exercise-2", position: 2, plannedSets: 3, targetReps: 12, restSeconds: 90, autoRest: true } });
  });

  it("prevents the same catalogue exercise from being added twice", async () => {
    await putOfflineWorkout(workout);
    await expect(addExerciseLocally(workout.id, { exerciseId: "exercise-1", slug: "chest-press", name: "Chest Press", defaultTargetReps: 12, loadTrackingType: "MACHINE_LEVEL", loadEntryMode: "STACK_TOTAL", equipmentName: "Chest Press", imagePath: null })).rejects.toThrow("already in the workout");
    expect(await getOfflineOutbox()).toEqual([]);
  });

  it.each([ ["incline-bench-pulls", 75], ["seated-incline-dumbbell-biceps-curl", 60], ["incline-bench-reverse-fly", 60] ] as const)("preserves %s defaults in local state and sync payload", async (slug, restSeconds) => {
    await putOfflineWorkout(workout);
    const created = await addExerciseLocally(workout.id, { exerciseId: slug, slug, name: slug, defaultRestSeconds: slug === "incline-bench-pulls" ? 75 : 60, defaultTargetReps: 12, loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL", equipmentName: "Dumbbells", imagePath: `/media/exercises/${slug}/${slug}-1280.webp` });
    expect(created).toMatchObject({ plannedSets: 3, targetReps: 12, restSeconds, autoRest: true, loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL" });
    expect(created.sets).toHaveLength(3);
    expect((await getOfflineOutbox())[0]).toMatchObject({ type: "ADD_EXERCISE", payload: { restSeconds, plannedSets: 3, autoRest: true } });
  });

  it("clears the workout, timer, and outbox on explicit private-data reset", async () => {
    await putOfflineWorkout(workout); await putOfflineTimer({ id: "timer-1", setLogId: "set-1", status: "PAUSED", configuredSeconds: 120, startedAt: workout.startedAt, endsAt: null, pausedAt: workout.startedAt, pausedRemainingMs: 60_125, exerciseName: "Chest Press", completedSetNumber: 1, nextSetId: null, updatedAt: workout.updatedAt }); await queueOfflineMutation({ type: "UPSERT_SET", sessionId: workout.id, targetId: "set-1", payload: {} });
    await clearPrivateOfflineData();
    expect(await getOfflineWorkout(workout.id)).toBeNull(); expect(await getOfflineTimer()).toBeNull(); expect(await getOfflineOutbox()).toEqual([]);
  });
});

it("refreshes cached insights without overwriting a concurrent set edit or touching the timer and outbox", async () => {
  configureOfflineOwner("test-user");
  await clearPrivateOfflineData();
  const local = structuredClone(workout);
  local.exercises[0].exerciseRevisionId = "revision";
  await putOfflineWorkout(local);
  const snapshot = structuredClone(local);
  snapshot.exercises[0].insights = analyseTraining([{ date:"2026-08-30T10:00:00Z", sets:[{number:1,load:30,work:10,effort:null}] }],"2026-08-31T09:01:00Z");
  const saving = saveSetLocally({sessionId:local.id,exerciseSessionId:local.exercises[0].id,setId:"set-1",actualReps:9,loadValue:25,completed:true});
  await saving;
  const pending = await getOfflineOutbox();
  const timer = await getOfflineTimer();
  expect(timer).not.toBeNull();
  const refreshed = await prepareOfflineWorkout(snapshot);
  expect(refreshed.exercises[0].sets[0]).toMatchObject({actualReps:9});
  expect(refreshed.exercises[0].insights).toEqual(snapshot.exercises[0].insights);
  expect(await getOfflineOutbox()).toEqual(pending);
  expect(await getOfflineTimer()).toEqual(timer);
});

it("claims an achievement once across concurrent offline tabs", async () => {
  configureOfflineOwner("test-user");
  await clearPrivateOfflineData();
  const claims = await Promise.all(Array.from({length:6},()=>claimTrainingAchievement("exercise-repetition-record")));
  expect(claims.filter(Boolean)).toHaveLength(1);
  expect(await claimTrainingAchievement("exercise-repetition-record")).toBe(false);
});
