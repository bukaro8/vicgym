import { beforeEach, describe, expect, it, vi } from "vitest";
import { beginCloudinaryUpload, finishCloudinaryUpload, VIDEO_TRANSFORM } from "./cloudinary-media";
import { v2 as cloudinary } from "cloudinary";

const admin = { id: "admin", role: "ADMIN", email: "admin@example.invalid" } as const;
const uuid = "11111111-1111-4111-8111-111111111111";
const upload = { id: uuid, ownerId: admin.id, kind: "VIDEO", checksum: "v1:" + "a".repeat(64), publicId: "vicgym/v1/" + uuid, assetId: null, sourceFilename: "gemini.mp4" };
beforeEach(() => {
  vi.restoreAllMocks();
  vi.stubEnv("CLOUDINARY_CLOUD_NAME", "fixture-cloud");
  vi.stubEnv("CLOUDINARY_API_KEY", "fixture-key");
  vi.stubEnv("CLOUDINARY_API_SECRET", "private-test-secret");
});

describe("signed direct Cloudinary uploads", () => {
  it("signs a fixed destination and optimisation policy without exposing the secret", async () => {
    const db = { catalogueUpload: { findUnique: vi.fn().mockResolvedValue(null), count: vi.fn().mockResolvedValue(0), upsert: vi.fn().mockResolvedValue(upload) } };
    const result = await beginCloudinaryUpload(db as never, admin, { kind: "VIDEO", checksum: "a".repeat(64), filename: "Gemini.mp4" });
    expect(result.fields?.transformation).toBe(VIDEO_TRANSFORM);
    expect(result.fields?.overwrite).toBe(false);
    expect(result.fields?.signature).toBeTruthy();
    expect(JSON.stringify(result)).not.toContain("private-test-secret");
    expect(result.url).toBe("https://api.cloudinary.com/v1_1/fixture-cloud/video/upload");
  });
  it("rejects non-admins before issuing signatures or querying provider metadata", async () => {
    await expect(beginCloudinaryUpload({} as never, { ...admin, role: "USER" }, {})).rejects.toThrow();
  });
  it("requires upload ownership and does not trust a browser-provided URL", async () => {
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(null) } };
    await expect(finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).rejects.toThrow("not found");
    await expect(finishCloudinaryUpload(db as never, admin, { uploadId: uuid, storagePath: "https://evil.test/video.mp4" })).rejects.toThrow();
  });
  it("leaves replacements untouched while the provider is processing or unavailable", async () => {
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(upload) } };
    vi.spyOn(cloudinary.api, "resource").mockRejectedValueOnce({ http_code: 404 }).mockRejectedValueOnce({ http_code: 503 });
    expect(await finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).toEqual({ pending: true });
    await expect(finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).rejects.toThrow("temporarily unavailable");
  });
  it("rejects corrupted, oversized, audible or mismatched provider metadata", async () => {
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(upload) } };
    const valid = { public_id: upload.publicId, asset_id: uuid, resource_type: "video", type: "upload", context: { custom: { vicgym_upload: uuid } }, version: 2, format: "mp4", bytes: 1500000, width: 1280, height: 720, duration: 8, video: { codec: "h264" } };
    const resource = vi.spyOn(cloudinary.api, "resource");
    for (const difference of [{ public_id: "another-id" }, { bytes: 100_000_001 }, { duration: NaN }, { duration: 0.2 }, { duration: 99 }, { audio: { codec: "aac" } }, { video: { codec: "hevc" } }]) {
      resource.mockResolvedValueOnce({ ...valid, ...difference });
      await expect(finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).rejects.toThrow();
    }
  });
  it("accepts verified short Fitify loops without creating a repeated video variant", async () => {
    const asset = { id: uuid, durationSeconds: 1 };
    const tx = { $queryRaw: vi.fn(), catalogueUpload: { findUniqueOrThrow: vi.fn().mockResolvedValue(upload), update: vi.fn() }, catalogueAsset: { create: vi.fn().mockResolvedValue(asset) } };
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(upload) }, $transaction: (fn: (value: typeof tx) => unknown) => fn(tx) };
    vi.spyOn(cloudinary.api, "resource").mockResolvedValue({ public_id: upload.publicId, asset_id: uuid, resource_type: "video", type: "upload", context: { custom: { vicgym_upload: uuid } }, version: 2, format: "mp4", bytes: 100000, width: 704, height: 504, duration: 1, video: { codec: "h264" } });
    expect(await finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).toEqual({ asset });
    expect(tx.catalogueAsset.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ durationSeconds: 1 }) }));
  });
});
