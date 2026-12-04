import { describe, expect, it, vi } from "vitest";
import { validLibraryInput } from "@/test/library-fixture";
import { previewLibraryExercise, publishLibraryExercise } from "./exercise-library";

const admin = { id: "actor", role: "ADMIN", email: "admin@example.invalid" } as const;
describe("exercise library authorisation and concurrency", () => {
  it("rejects users before reading or writing catalogue data", async () => {
    const db = { $transaction: vi.fn() };
    await expect(publishLibraryExercise(db as never, { ...admin, role: "USER" }, validLibraryInput)).rejects.toThrow();
    expect(db.$transaction).not.toHaveBeenCalled();
  });
  it("rejects stale revisions before any write", async () => {
    const id = "22222222-2222-4222-8222-222222222222";
    const tx = { $queryRaw: vi.fn(), exercise: { findUnique: vi.fn().mockResolvedValue({ id, slug: validLibraryInput.slug, currentRevisionId: id }), update: vi.fn() } };
    const db = { $transaction: (callback: (value: typeof tx) => unknown) => callback(tx) };
    await expect(publishLibraryExercise(db as never, admin, { ...validLibraryInput, exerciseId: id })).rejects.toThrow("changed");
    expect(tx.exercise.update).not.toHaveBeenCalled();
  });
  it("preview validates ownership of staged assets", async () => {
    const tx = { exercise: { findUnique: vi.fn().mockResolvedValue(null) }, muscle: { count: vi.fn().mockResolvedValue(1) }, equipment: { count: vi.fn().mockResolvedValue(0) }, catalogueAsset: { findFirst: vi.fn().mockResolvedValue(null) } };
    const db = { $transaction: (callback: (value: typeof tx) => unknown) => callback(tx) };
    await expect(previewLibraryExercise(db as never, admin, { ...validLibraryInput, image: { action: "replace", assetId: validLibraryInput.primaryMuscleId, alt: "Image" } })).rejects.toThrow("another administrator");
    expect(tx.catalogueAsset.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ ownerId: admin.id, kind: "IMAGE" }) }));
  });
});
