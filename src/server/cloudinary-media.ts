import { randomUUID } from "node:crypto";
import { v2 as cloudinary } from "cloudinary";
import { z } from "zod";
import type { PrismaClient } from "@/generated/prisma/client";
import { assertAdminUser, type AuthenticatedUser } from "@/lib/authorization";
import { MediaValidationError } from "./media-storage";

export const IMAGE_TRANSFORM = "c_limit,h_1280,w_1280/q_90";
export const VIDEO_TRANSFORM = "ac_none,br_1200k,c_limit,du_10,h_720,so_0,vc_h264,w_1280";

export function cloudinaryConfig() {
  const cloud = process.env.CLOUDINARY_CLOUD_NAME;
  const key = process.env.CLOUDINARY_API_KEY;
  const secret = process.env.CLOUDINARY_API_SECRET;
  if (!cloud || !/^[a-z0-9_-]+$/i.test(cloud) || !key || !secret) throw new MediaValidationError("Cloudinary uploads are not configured. Contact the administrator.");
  cloudinary.config({ cloud_name: cloud, api_key: key, api_secret: secret, secure: true });
  return { cloud, key, secret };
}

export const beginUploadSchema = z.object({
  kind: z.enum(["IMAGE", "VIDEO"]), checksum: z.string().regex(/^[a-f0-9]{64}$/),
  filename: z.string().trim().min(1).max(200),
}).strict();
const finishSchema = z.object({ uploadId: z.string().uuid() }).strict();

type ProcessedVideo = {
  width: number; height: number; bytes: number; duration?: unknown; codec?: unknown;
  video_metadata?: { duration?: unknown; video?: { codec?: unknown }; audio?: unknown } | null;
};

/** The Admin API nests stream details in video_metadata, unlike the upload response. */
export function validateCloudinaryVideo(result: ProcessedVideo) {
  const duration = result.duration ?? result.video_metadata?.duration;
  const codec = result.video_metadata?.video?.codec ?? result.codec;
  const audio = result.video_metadata?.audio;
  // An explicit empty audio object confirms silence; omitted metadata does not.
  const silent = audio !== null && typeof audio === "object" && !Array.isArray(audio) && Object.keys(audio).length === 0;
  if (result.width > 1280 || result.height > 720 || typeof duration !== "number" || !Number.isFinite(duration) || duration < 0.5 || duration > 10.3 ||
    result.bytes > 3_000_000 || codec !== "h264" || !silent) throw new MediaValidationError("Video must be silent H.264, 0.5–10 seconds and at most 720p. Try a shorter source.");
  return duration;
}

/** Parameters are fixed server-side. Neither transformation nor destination can be chosen by the browser. */
export async function beginCloudinaryUpload(db: PrismaClient, actor: AuthenticatedUser, raw: unknown) {
  assertAdminUser(actor);
  const input = beginUploadSchema.parse(raw);
  const config = cloudinaryConfig();
  const checksum = "v1:" + input.checksum;
  const existing = await db.catalogueUpload.findUnique({ where: { ownerId_kind_checksum: { ownerId: actor.id, kind: input.kind, checksum } } });
  if (!existing && await db.catalogueUpload.count({ where: { ownerId: actor.id, assetId: null } }) >= 30) throw new MediaValidationError("Too many unfinished uploads. Review staged uploads before creating more.");
  const upload = await db.catalogueUpload.upsert({
    where: { ownerId_kind_checksum: { ownerId: actor.id, kind: input.kind, checksum } },
    create: { kind: input.kind, checksum, sourceFilename: input.filename, ownerId: actor.id, publicId: `vicgym/v1/${randomUUID()}` },
    update: { updatedAt: new Date() },
  });
  if (upload.assetId) {
    const asset = await db.catalogueAsset.findUniqueOrThrow({ where: { id: upload.assetId } });
    return { asset };
  }
  // Limit abandoned uploads per administrator without adding a queue or new infrastructure.
  const resourceType = input.kind === "IMAGE" ? "image" : "video";
  const params = {
    timestamp: Math.floor(Date.now() / 1000), public_id: upload.publicId, overwrite: false,
    transformation: input.kind === "IMAGE" ? IMAGE_TRANSFORM : VIDEO_TRANSFORM,
    format: input.kind === "IMAGE" ? "webp" : "mp4",
    allowed_formats: input.kind === "IMAGE" ? "webp,jpg,jpeg,png" : "mp4",
    context: `vicgym_upload=${upload.id}`,
  };
  const signature = cloudinary.utils.api_sign_request(params, config.secret);
  return { uploadId: upload.id, recover: Boolean(existing), url: `https://api.cloudinary.com/v1_1/${config.cloud}/${resourceType}/upload`, fields: { ...params, signature, api_key: config.key } };
}

/** Retrieve authenticated provider metadata. The browser's claimed URL, dimensions and signature are never trusted. */
export async function finishCloudinaryUpload(db: PrismaClient, actor: AuthenticatedUser, raw: unknown) {
  assertAdminUser(actor);
  const { uploadId } = finishSchema.parse(raw);
  const upload = await db.catalogueUpload.findFirst({ where: { id: uploadId, ownerId: actor.id } });
  if (!upload) throw new MediaValidationError("Upload not found");
  if (upload.assetId) return { asset: await db.catalogueAsset.findUniqueOrThrow({ where: { id: upload.assetId } }) };
  const config = cloudinaryConfig();
  const resourceType = upload.kind === "IMAGE" ? "image" : "video";
  let result;
  try { result = await cloudinary.api.resource(upload.publicId, { resource_type: resourceType, context: true, media_metadata: true, timeout: 10000 }); }
  catch (error) {
    if ((error as { http_code?: number }).http_code === 404) return { pending: true };
    if ((error as { http_code?: number }).http_code === 429 || (error as { http_code?: number }).http_code === 420) throw new MediaValidationError("Cloudinary API rate limit reached. Pause and retry after your account limit resets; completed uploads are retained.");
    throw new MediaValidationError("Cloudinary verification is temporarily unavailable. Retry verification.");
  }
  const format = upload.kind === "IMAGE" ? "webp" : "mp4";
  if (result.public_id !== upload.publicId || result.resource_type !== resourceType || result.type !== "upload" ||
    result.context?.custom?.vicgym_upload !== upload.id || !result.asset_id || !Number.isInteger(result.version) ||
    result.format !== format || !Number.isFinite(result.bytes) || result.bytes <= 0 ||
    !Number.isInteger(result.width) || !Number.isInteger(result.height) || result.width < 1 || result.height < 1) throw new MediaValidationError("Cloudinary metadata did not match this upload");
  let durationSeconds: number | null = null;
  if (upload.kind === "IMAGE") {
    if (result.width > 1280 || result.height > 1280 || result.width * result.height > 25_000_000 || result.bytes > 10_000_000) throw new MediaValidationError("Image did not meet upload limits");
  } else {
    durationSeconds = validateCloudinaryVideo(result);
  }
  // Build a versioned original URL: the original already has the fixed incoming optimisation applied.
  const storagePath = `https://res.cloudinary.com/${config.cloud}/${resourceType}/upload/v${result.version}/${upload.publicId}.${format}`;
  return db.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM "CatalogueUpload" WHERE id = ${upload.id}::uuid FOR UPDATE`;
    const current = await tx.catalogueUpload.findUniqueOrThrow({ where: { id: upload.id } });
    if (current.assetId) return { asset: await tx.catalogueAsset.findUniqueOrThrow({ where: { id: current.assetId } }) };
    const asset = await tx.catalogueAsset.create({ data: {
      ownerId: actor.id, kind: upload.kind, storagePath, sourceFilename: upload.sourceFilename,
      byteSize: result.bytes, width: result.width, height: result.height, durationSeconds,
      cloudinaryPublicId: upload.publicId, cloudinaryAssetId: result.asset_id, cloudinaryVersion: result.version, checksum: upload.checksum,
    } });
    await tx.catalogueUpload.update({ where: { id: upload.id }, data: { assetId: asset.id } });
    return { asset };
  });
}
