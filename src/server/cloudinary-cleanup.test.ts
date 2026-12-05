import { beforeEach, describe, expect, it, vi } from "vitest";
import { v2 as cloudinary } from "cloudinary";
import { cleanupCloudinaryUploads } from "./cloudinary-cleanup";

beforeEach(() => { vi.restoreAllMocks(); });
const upload = { id: "11111111-1111-4111-8111-111111111111", publicId: "vicgym/v1/11111111-1111-4111-8111-111111111111", kind: "IMAGE", assetId: "asset", updatedAt: new Date("2020-01-01") };
function database(references: number) {
  const tx = { $queryRaw: vi.fn(), catalogueUpload: { findUnique: vi.fn().mockResolvedValue(upload), delete: vi.fn() }, exerciseMedia: { count: vi.fn().mockResolvedValue(references) }, bulkExerciseImportItem: { count: vi.fn().mockResolvedValue(0) }, catalogueAsset: { delete: vi.fn() } };
  return { tx, db: { catalogueUpload: { findMany: vi.fn().mockResolvedValue([upload]) }, $transaction: (callback: (value: typeof tx) => unknown) => callback(tx) } };
}
describe("Cloudinary orphan maintenance", () => {
  it("retains referenced assets including disabled historical associations", async () => {
    const { db, tx } = database(1);
    const destroy = vi.spyOn(cloudinary.uploader, "destroy");
    expect((await cleanupCloudinaryUploads(db as never, true))[0].status).toBe("referenced-retained");
    expect(destroy).not.toHaveBeenCalled(); expect(tx.catalogueAsset.delete).not.toHaveBeenCalled();
    expect(tx.exerciseMedia.count).toHaveBeenCalledWith({ where: { provider: "vicgym-upload", externalId: "asset" } });
  });
  it("dry-run never invokes provider deletion or changes metadata", async () => {
    const { db, tx } = database(0);
    const destroy = vi.spyOn(cloudinary.uploader, "destroy");
    expect((await cleanupCloudinaryUploads(db as never, false))[0].status).toBe("eligible-dry-run");
    expect(destroy).not.toHaveBeenCalled(); expect(tx.catalogueUpload.delete).not.toHaveBeenCalled();
  });
  it("retains staged assets belonging to a resumable bulk import", async () => {
    const { db, tx } = database(0);
    tx.bulkExerciseImportItem.count.mockResolvedValue(1);
    expect((await cleanupCloudinaryUploads(db as never, true))[0].status).toBe("import-staged-retained");
    expect(tx.catalogueAsset.delete).not.toHaveBeenCalled();
  });
});
