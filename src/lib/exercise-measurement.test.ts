import { describe, expect, it } from "vitest";
import { measurementLabel, validateSetMeasurement } from "./exercise-measurement";
import { importedMeasurement } from "@/server/coach-import";
import { libraryInputSchema } from "./library-input";
import { validLibraryInput } from "@/test/library-fixture";
import { performanceFromSession, progressChange, setVolume, type CompletedExerciseSession } from "@/server/progress-calculations";

const timed = { measurementType: "DURATION" };
describe("exercise measurement compatibility", () => {
  it("keeps legacy repetitions and rejects mixed units", () => {
    expect(validateSetMeasurement({}, { actualReps: 12 }, true)).toEqual({ actualReps: 12, actualDurationSeconds: null });
    expect(() => validateSetMeasurement({}, { actualReps: 12, actualDurationSeconds: 30 })).toThrow();
    expect(() => validateSetMeasurement(timed, { actualReps: 12, actualDurationSeconds: 30 })).toThrow();
    expect(() => validateSetMeasurement(timed, {}, true)).toThrow();
    for (const seconds of [-1, 1.5, 86401, Infinity]) expect(() => validateSetMeasurement(timed, { actualDurationSeconds: seconds })).toThrow();
    expect(validateSetMeasurement(timed, { actualDurationSeconds: 45 }, true).actualReps).toBeNull();
  });
  it("requires duration configuration at admin and programme boundaries", () => {
    expect(libraryInputSchema.safeParse({ ...validLibraryInput, ...timed }).success).toBe(false);
    expect(libraryInputSchema.parse({ ...validLibraryInput, ...timed, defaultDurationSeconds: 30 }).defaultDurationSeconds).toBe(30);
    expect(importedMeasurement({ targetDurationSeconds: 45 }, timed)).toMatchObject({ ...timed, targetDurationSeconds: 45 });
    expect(() => importedMeasurement({ targetReps: 12 }, timed)).toThrow();
    expect(() => importedMeasurement({ targetDurationSeconds: 45 }, {})).toThrow();
    expect(measurementLabel({ ...timed, targetDurationSeconds: 45 })).toBe("45s");
  });
  it("counts work seconds and excludes them from repetitions and kilogram volume", () => {
    const set = { ...timed, actualDurationSeconds: 45, actualReps: null, loadValue: 10, weightKg: null };
    expect(setVolume(set, "KILOGRAM", 2)).toBeNull();
    const session: CompletedExerciseSession = { ...timed, exerciseId: "e", exerciseSlug: "hold", exerciseName: "Hold", isAdHoc: false, completedAt: new Date(), startedAt: new Date(), loadTrackingType: "KILOGRAM", loadEntryMode: "TOTAL_LOAD", loadMultiplier: 1, primaryMuscles: [], secondaryMuscles: [], sets: [set] };
    const result = performanceFromSession(session);
    expect(result).toMatchObject({ completedSets: 1, totalDurationSeconds: 45, totalReps: 0, volumeKgReps: null });
    expect(progressChange(result, { ...result, totalDurationSeconds: 30 })).toBe("increased total exercise duration");
    expect(progressChange(result, { ...result, measurementType: "REPETITIONS" })).toBe("insufficient compatible history");
  });
});
