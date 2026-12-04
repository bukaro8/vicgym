import { describe, expect, it } from "vitest";
import { deriveDashboard } from "./progress-dashboard";
import { catalogueGuidance, revisionMuscles } from "./exercise-revisions";

describe("revision catalogue reads", () => {
  it("keeps a pinned empty classification and never substitutes current muscles", () => {
    expect(revisionMuscles({ snapshot: { muscles: [] } }, [{ role: "PRIMARY", muscle: { slug: "chest", name: "Chest" } }])).toEqual([]);
  });
  it("uses captured classification even when the live catalogue changes", () => {
    const pinned = { snapshot: { muscles: [{ role: "PRIMARY", muscle: { slug: "chest", name: "Original chest" } }] } };
    expect(revisionMuscles(pinned, [{ role: "PRIMARY", muscle: { slug: "biceps", name: "Biceps" } }])[0].muscle.name).toBe("Original chest");
  });
  it("keeps historical muscle distribution totals after live reclassification", () => {
    const now = new Date("2026-12-04T12:00:00Z");
    const pin = { snapshot: { muscles: [{ role: "PRIMARY", muscle: { slug: "chest", name: "Chest" } }] } };
    const distribution = (live: string) => deriveDashboard([{
      status: "COMPLETED", startedAt: now, completedAt: now, cardioStoppedAt: null,
      exerciseSessions: [{ setLogs: [{ completedAt: now, actualReps: 12 }],
        exercise: { muscles: revisionMuscles(pin, [{ role: "PRIMARY", muscle: { slug: live, name: live } }]) } }],
    }], "all", now).muscles;
    expect(distribution("biceps")).toEqual(distribution("chest"));
    expect(distribution("biceps").find((item) => item.name === "Chest")?.value).toBe(1);
  });
  it("includes runtime prose, defaults and all required equipment without a seed entry", () => {
    const text = catalogueGuidance({ instructions: "Runtime instructions", techniqueGuidance: "Runtime cue", defaultTargetReps: 9, defaultRestSeconds: 43, requiredEquipment: [{ equipment: { name: "Weights" } }, { equipment: { name: "Bench" } }] });
    for (const value of ["Runtime instructions", "Runtime cue", "9", "43", "Weights and Bench"]) expect(text).toContain(value);
  });
});
