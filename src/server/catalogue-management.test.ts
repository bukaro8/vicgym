import { describe, it, expect, vi } from "vitest";
import {
  previewCatalogueOperation,
  applyCatalogueOperation,
  dismissDuplicate,
} from "./catalogue-management";
const actor = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@example.invalid",
  role: "ADMIN",
} as const;
const id = "22222222-2222-4222-8222-222222222222";
describe("catalogue management boundaries", () => {
  it("rejects users before querying or modifying catalogue data", async () => {
    const user = { ...actor, role: "USER" } as const;
    for (const call of [
      () => previewCatalogueOperation({} as never, user, {}),
      () => applyCatalogueOperation({} as never, user, id),
      () => dismissDuplicate({} as never, user, "pair", "reason"),
    ])
      await expect(call()).rejects.toThrow("Administrator");
  });
  it("rejects another administrator's confirmation token", async () => {
    const tx = {
      $executeRaw: vi.fn(),
      catalogueOperation: { findFirst: vi.fn().mockResolvedValue(null) },
      exercise: { update: vi.fn() },
    };
    const db = { $transaction: (fn: (v: typeof tx) => unknown) => fn(tx) };
    await expect(
      applyCatalogueOperation(db as never, actor, id),
    ).rejects.toThrow("not found");
    expect(tx.exercise.update).not.toHaveBeenCalled();
    expect(tx.catalogueOperation.findFirst).toHaveBeenCalledWith({
      where: { id, ownerId: actor.id },
    });
  });
  it("rejects duplicate selection identifiers before transaction access", async () => {
    const db = { $transaction: vi.fn() };
    await expect(
      previewCatalogueOperation(db as never, actor, {
        kind: "ARCHIVE",
        ids: [id, id],
      }),
    ).rejects.toThrow("Repeated");
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("previews protected references without changing exercise rows", async () => {
    const row = {
      id,
      name: "Protected",
      active: true,
      currentRevisionId: id,
      updatedAt: new Date(),
      deletedAt: null,
      mergedIntoId: null,
      _count: {
        workoutExercises: 1,
        exerciseSessions: 1,
        mergedExercises: 0,
        revisions: 1,
      },
    };
    const tx = {
      exercise: { findMany: vi.fn().mockResolvedValue([row]), update: vi.fn() },
      catalogueOperation: { create: vi.fn().mockImplementation((r) => r.data) },
    };
    const db = { $transaction: (fn: (v: typeof tx) => unknown) => fn(tx) };
    await previewCatalogueOperation(db as never, actor, {
      kind: "DELETE",
      ids: [id],
    });
    const plan = tx.catalogueOperation.create.mock.calls[0][0].data.preview;
    expect(plan.eligible).toHaveLength(0);
    expect(plan.blocked[0].reason).toContain("1 programme slots");
    expect(tx.exercise.update).not.toHaveBeenCalled();
  });
});
