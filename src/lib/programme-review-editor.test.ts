import { describe, expect, it } from "vitest";
import { defaultBuilderSlot, type BuilderProfile, type BuilderDocument } from "./programme-builder";
import { editReviewExercise, replaceReviewExercise } from "./programme-review-editor";
const profile: BuilderProfile = { id: crypto.randomUUID(), revisionId: crypto.randomUUID(), slug: "press", name: "Press", aliases: [], active: true, available: true, measurementType: "REPETITIONS", defaultTargetReps: 10, defaultDurationSeconds: null, defaultRestSeconds: 60, loadTrackingType: "KILOGRAM", loadEntryMode: "PER_DUMBBELL", loadMultiplier: 2, repMode: "TOTAL", muscles: [], equipment: [], imagePath: null, videoPath: null };
const first = { ...defaultBuilderSlot(profile), sets: 3, loadValue: 20 };
const second = { ...defaultBuilderSlot(profile), sets: 5, loadValue: 30, restSeconds: 90 };
const doc: BuilderDocument = { name: "Plan", slug: "plan", notes: "", weeklySchedule: null, days: [{ key: crypto.randomUUID(), slug: "a", name: "A", exercises: [first] }, { key: crypto.randomUUID(), slug: "b", name: "B", exercises: [second] }] };
describe("interactive programme review", () => {
  it("propagates only the edited fields and preserves day-specific values", () => {
    const next = editReviewExercise(doc, "a", first.key, { targetReps: 12 }, true);
    expect(next.days[1].exercises[0]).toEqual({ ...second, targetReps: 12 });
    expect(doc.days[0].exercises[0]).toEqual(first);
    expect(editReviewExercise(doc, "a", first.key, { sets: 4 }, false).days[1].exercises[0]).toEqual(second);
  });
  it("replaces in place with the current revision and clears incompatible load", () => {
    const replacement = { ...profile, id: crypto.randomUUID(), revisionId: crypto.randomUUID(), loadTrackingType: "MACHINE_LEVEL" as const, loadEntryMode: "NONE" as const };
    const next = replaceReviewExercise(doc, "a", first.key, replacement, true);
    expect(next.days[0].exercises[0]).toMatchObject({ key: first.key, exerciseId: replacement.id, exerciseRevisionId: replacement.revisionId, loadValue: null, sets: 3 });
    expect(next.days[1].exercises[0]).toMatchObject({ key: second.key, sets: 5, restSeconds: 90, loadValue: null });
  });
  it("uses duration defaults when replacing a repetition movement", () => {
    const replacement = { ...profile, id: crypto.randomUUID(), measurementType: "DURATION" as const, defaultDurationSeconds: 45 };
    expect(replaceReviewExercise(doc, "a", first.key, replacement, false).days[0].exercises[0]).toMatchObject({ targetDurationSeconds: 45, loadValue: null, measurementType: "DURATION" });
  });
  it("rejects replacements that would duplicate an exercise on a target day", () => {
    const replacement = { ...profile, id: crypto.randomUUID() };
    const duplicate = { ...doc, days: [{ ...doc.days[0], exercises: [first, defaultBuilderSlot(replacement)] }, doc.days[1]] };
    expect(() => replaceReviewExercise(duplicate, "a", first.key, replacement, true)).toThrow("already appears");
  });
});
