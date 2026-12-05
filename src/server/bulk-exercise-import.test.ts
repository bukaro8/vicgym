import { describe, expect, it, vi } from "vitest";
import { approveBulkItems, checkpointBulkAssets, listBulkImports, previewBulkImport, publishBulkItem } from "./bulk-exercise-import";
import { validLibraryInput } from "@/test/library-fixture";
const actor = { id: "11111111-1111-4111-8111-111111111111", role: "ADMIN", email: "admin@example.invalid" } as const;
const manifest = { format: "vicgym-exercises-v1", name: "Fixture", source: "fixture", exercises: [{ sourceId: "demo", sourceUrl: "https://example.test/demo", input: validLibraryInput, primaryMuscle: "chest", secondaryMuscles: [], equipment: [] }] };
function database() {
  const tx = { bulkExerciseImportItem: { findFirst: vi.fn(), update: vi.fn() } };
  return { bulkExerciseImport: { findUnique: vi.fn().mockResolvedValue(null), create: vi.fn().mockImplementation((v) => v.data) }, exercise: { findMany: vi.fn().mockResolvedValue([]) }, muscle: { findMany: vi.fn().mockResolvedValue([{ id: validLibraryInput.primaryMuscleId, slug: "chest" }]) }, equipment: { findMany: vi.fn().mockResolvedValue([]) }, bulkExerciseSource: { findMany: vi.fn().mockResolvedValue([]) }, tx, $transaction: (fn: (v: typeof tx) => unknown) => fn(tx) };
}
describe("bulk importer boundaries", () => {
  it("rejects non-admins before database access", async () => {
    const db = {} as never, user = { ...actor, role: "USER" } as const;
    for (const call of [() => previewBulkImport(db, user, {}), () => listBulkImports(db, user), () => approveBulkItems(db, user, [], false), () => checkpointBulkAssets(db, user, actor.id, {}), () => publishBulkItem(db, user, actor.id, false)]) await expect(call()).rejects.toThrow("Administrator");
  });
  it("stages a complete preview without writing exercise data", async () => {
    const db = database();
    await previewBulkImport(db as never, actor, manifest);
    const result = db.bulkExerciseImport.create.mock.calls[0][0].data;
    expect(result.items.create[0].preview.classification).toBe("New exercise");
    expect(result.items.create[0].status).toBe("READY");
    expect(result.ownerId).toBe(actor.id);
  });
  it("blocks unknown muscles and conflicting slugs", async () => {
    const db = database(); db.muscle.findMany.mockResolvedValue([]);
    db.exercise.findMany.mockResolvedValue([{ ...validLibraryInput, id: actor.id, requiredEquipment: [], media: [] }] as never);
    await previewBulkImport(db as never, actor, manifest);
    const result = db.bulkExerciseImport.create.mock.calls[0][0].data;
    expect(result.items.create[0].status).toBe("BLOCKED");
    expect(result.items.create[0].preview.issues.join(" ")).toMatch(/Slug.*Unknown muscle/);
  });
  it("requires individual duplicate acknowledgement before approval", async () => {
    const db = database(); db.tx.bulkExerciseImportItem.findFirst.mockResolvedValue({ id: actor.id, status: "READY", preview: { issues: [], classification: "Potential duplicate" } });
    await expect(approveBulkItems(db as never, actor, [actor.id], false)).rejects.toThrow("acknowledge");
    expect(db.tx.bulkExerciseImportItem.update).not.toHaveBeenCalled();
    await approveBulkItems(db as never, actor, [actor.id], true);
    expect(db.tx.bulkExerciseImportItem.update).toHaveBeenCalledOnce();
  });
  it("does not return another administrator's package checkpoint", async () => {
    const db = database(); db.bulkExerciseImport.findUnique.mockResolvedValue({ ownerId: "other" } as never);
    await expect(previewBulkImport(db as never, actor, manifest)).rejects.toThrow("another administrator");
  });
  it("does not remap an existing identity by a matching slug", async () => {
    const db = database();
    const raw = structuredClone(manifest); raw.exercises[0].input = { ...raw.exercises[0].input, exerciseId: actor.id } as never;
    await previewBulkImport(db as never, actor, raw);
    const result = db.bulkExerciseImport.create.mock.calls[0][0].data;
    expect(result.items.create[0].preview.issues).toContain("Existing exercise ID not found; identities cannot be remapped automatically");
  });
});
