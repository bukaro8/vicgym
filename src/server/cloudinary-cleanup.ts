import { v2 as cloudinary } from "cloudinary";
import type { PrismaClient } from "@/generated/prisma/client";
import { cloudinaryConfig } from "./cloudinary-media";

/** Explicit operator maintenance only. Historical/published associations always prevent deletion. */
export async function cleanupCloudinaryUploads(db: PrismaClient, apply: boolean) {
  const candidates = await db.catalogueUpload.findMany({
    where: { OR: [
      { assetId: null, updatedAt: { lt: new Date(Date.now() - 2 * 3600000) } },
      { assetId: { not: null }, updatedAt: { lt: new Date(Date.now() - 7 * 86400000) } },
    ] }, take: 50, orderBy: { updatedAt: "asc" },
  });
  const results: Array<{ id: string; status: string }> = [];
  for (const candidate of candidates) {
    await db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM "CatalogueUpload" WHERE id = ${candidate.id}::uuid FOR UPDATE`;
      const upload = await tx.catalogueUpload.findUnique({ where: { id: candidate.id } });
      if (!upload || upload.updatedAt.getTime() !== candidate.updatedAt.getTime()) return;
      if (!/^vicgym\/v1\/[a-f0-9-]{36}$/.test(upload.publicId)) return;
      if (upload.assetId) {
        await tx.$queryRaw`SELECT id FROM "CatalogueAsset" WHERE id = ${upload.assetId}::uuid FOR UPDATE`;
        // Disabled media rows still protect history and cached offline references.
        if (await tx.exerciseMedia.count({ where: { provider: "vicgym-upload", externalId: upload.assetId } })) {
          results.push({ id: upload.id, status: "referenced-retained" }); return;
        }
        if (await tx.bulkExerciseImportItem.count({ where: { OR: [{ imageAssetId: upload.assetId }, { videoAssetId: upload.assetId }] } })) {
          results.push({ id: upload.id, status: "import-staged-retained" }); return;
        }
      }
      if (!apply) { results.push({ id: upload.id, status: "eligible-dry-run" }); return; }
      cloudinaryConfig();
      const options = { resource_type: upload.kind === "IMAGE" ? "image" as const : "video" as const, invalidate: true, timeout: 10000 };
      const response = await cloudinary.uploader.destroy(upload.publicId, options);
      if (!["ok", "not found"].includes(response.result)) throw new Error("Cloudinary cleanup was not confirmed");
      if (upload.assetId) await tx.catalogueAsset.delete({ where: { id: upload.assetId } });
      await tx.catalogueUpload.delete({ where: { id: upload.id } });
      results.push({ id: upload.id, status: "deleted-unpublished" });
    }, { timeout: 20000 });
  }
  return results;
}
