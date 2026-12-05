import { beforeEach, describe, expect, it, vi } from "vitest";
import { beginCloudinaryUpload, finishCloudinaryUpload, validateCloudinaryVideo, VIDEO_TRANSFORM } from "./cloudinary-media";
import { v2 as cloudinary } from "cloudinary";
import { MediaValidationError } from "./media-storage";

const admin = { id: "admin", role: "ADMIN", email: "admin@example.invalid" } as const;
const uuid = "11111111-1111-4111-8111-111111111111";
const upload = { id: uuid, ownerId: admin.id, kind: "VIDEO", checksum: "v1:" + "a".repeat(64), publicId: "vicgym/v1/" + uuid, assetId: null, sourceFilename: "gemini.mp4" };
// Actual Admin API media_metadata response shape from Bench Hip Thrust; identifiers substituted.
// In particular, there are no top-level `video` or `audio` objects.
const processedVideo = {
  public_id: upload.publicId, asset_id: uuid, resource_type: "video", type: "upload",
  context: { custom: { vicgym_upload: uuid } }, version: 2, format: "mp4",
  bytes: 149897, width: 704, height: 504, duration: 3.566667, codec: "h264",
  video_metadata: { duration: 3.566667, width: 704, height: 504, audio: {}, video: { codec: "h264", pix_format: "yuv420p", profile: "High", bit_rate: "329701" } },
};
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
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(upload) }, $transaction: vi.fn() };
    const resource = vi.spyOn(cloudinary.api, "resource");
    for (const difference of [
      { public_id: "another-id" }, { bytes: 3_000_001 }, { width: 1281 }, { height: 721 },
      { duration: NaN }, { duration: 0.2 }, { duration: 99 },
      { video_metadata: { ...processedVideo.video_metadata, audio: { codec: "aac" } }, audio: {} },
      { video_metadata: { ...processedVideo.video_metadata, video: { codec: "hevc" } } },
      { duration: undefined, video_metadata: { ...processedVideo.video_metadata, duration: undefined } },
      { codec: undefined, video_metadata: { ...processedVideo.video_metadata, video: undefined } },
      { video_metadata: undefined },
      { video_metadata: { ...processedVideo.video_metadata, audio: undefined } },
    ]) {
      resource.mockResolvedValueOnce({ ...processedVideo, ...difference });
      await expect(finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).rejects.toBeInstanceOf(MediaValidationError);
      expect(db.$transaction).not.toHaveBeenCalled();
    }
  });
  it("requests detailed metadata and accepts the production Admin API response without top-level streams", async () => {
    const tx = { $queryRaw: vi.fn(), catalogueUpload: { findUniqueOrThrow: vi.fn().mockResolvedValue(upload), update: vi.fn() }, catalogueAsset: { create: vi.fn().mockImplementation(({ data }) => ({ id: uuid, ...data })) } };
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(upload) }, $transaction: (fn: (value: typeof tx) => unknown) => fn(tx) };
    const resource = vi.spyOn(cloudinary.api, "resource").mockResolvedValue(processedVideo);
    const result = await finishCloudinaryUpload(db as never, admin, { uploadId: uuid });
    expect(resource).toHaveBeenCalledWith(upload.publicId, expect.objectContaining({ resource_type: "video", context: true, media_metadata: true }));
    expect(result.asset?.durationSeconds).toBe(3.566667);
    expect(tx.catalogueAsset.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ durationSeconds: 3.566667, byteSize: 149897, width: 704, height: 504 }) }));
    expect(tx.catalogueUpload.update).toHaveBeenCalledWith({ where: { id: uuid }, data: { assetId: uuid } });
  });
  it("supports the returned root codec and nested duration fields", () => {
    expect(validateCloudinaryVideo({ ...processedVideo, duration: undefined, video_metadata: { ...processedVideo.video_metadata, video: undefined } })).toBe(3.566667);
  });
  it("preserves duration boundaries and rejects incomplete audio metadata", () => {
    for (const duration of [0.5, 10.3]) expect(validateCloudinaryVideo({ ...processedVideo, duration })).toBe(duration);
    for (const duration of [0.499, 10.301, Infinity]) expect(() => validateCloudinaryVideo({ ...processedVideo, duration })).toThrow();
    for (const audio of [undefined, null, [], { codec: "aac" }]) expect(() => validateCloudinaryVideo({ ...processedVideo, video_metadata: { ...processedVideo.video_metadata, audio } })).toThrow();
  });
  it("reuses a completed upload checkpoint without querying or uploading to Cloudinary", async () => {
    const asset = { id: uuid, storagePath: "https://res.cloudinary.com/fixture/video/upload/v2/exercise.mp4" };
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue({ ...upload, assetId: uuid }) }, catalogueAsset: { findUniqueOrThrow: vi.fn().mockResolvedValue(asset) } };
    const resource = vi.spyOn(cloudinary.api, "resource");
    expect(await finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).toEqual({ asset });
    expect(resource).not.toHaveBeenCalled();
  });
  it("accepts verified short Fitify loops without creating a repeated video variant", async () => {
    const asset = { id: uuid, durationSeconds: 1 };
    const tx = { $queryRaw: vi.fn(), catalogueUpload: { findUniqueOrThrow: vi.fn().mockResolvedValue(upload), update: vi.fn() }, catalogueAsset: { create: vi.fn().mockResolvedValue(asset) } };
    const db = { catalogueUpload: { findFirst: vi.fn().mockResolvedValue(upload) }, $transaction: (fn: (value: typeof tx) => unknown) => fn(tx) };
    vi.spyOn(cloudinary.api, "resource").mockResolvedValue({ ...processedVideo, duration: 1, video_metadata: { ...processedVideo.video_metadata, duration: 1 } });
    expect(await finishCloudinaryUpload(db as never, admin, { uploadId: uuid })).toEqual({ asset });
    expect(tx.catalogueAsset.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ durationSeconds: 1 }) }));
  });
});
