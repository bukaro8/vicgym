import { z } from "zod";
import { NextResponse } from "next/server";
import { requireApiUser } from "@/server/auth";
import { authenticationErrorResponse } from "@/lib/http/auth-response";
import { getPrisma } from "@/lib/prisma";
import { readStoredMedia } from "@/server/media-storage";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ filename: string }> }) {
  try {
    const user = await requireApiUser();
    const { filename } = await context.params;
    if (!/^[0-9a-f-]{36}(?:-(?:640|1280)\.(?:webp|avif)|\.mp4)$/.test(filename)) return new NextResponse(null, { status: 404 });
    if (!z.string().uuid().safeParse(filename.slice(0, 36)).success) return new NextResponse(null, { status: 404 });
    const asset = await getPrisma().catalogueAsset.findUnique({ where: { id: filename.slice(0, 36) } });
    if (!asset || (asset.kind === "VIDEO") !== filename.endsWith(".mp4")) return new NextResponse(null, { status: 404 });
    const published = await getPrisma().exerciseMedia.count({ where: { provider: "vicgym-upload", externalId: asset.id } });
    if (!published && !(user.role === "ADMIN" && asset.ownerId === user.id)) return new NextResponse(null, { status: 404 });
    const bytes = await readStoredMedia(filename);
    const headers = new Headers({
      "Content-Type": filename.endsWith(".mp4") ? "video/mp4" : filename.endsWith(".avif") ? "image/avif" : "image/webp",
      "Cache-Control": published ? "private, max-age=31536000, immutable" : "private, no-store",
      "X-Content-Type-Options": "nosniff",
      "Accept-Ranges": "bytes",
    });
    const range = request.headers.get("range");
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      const start = match?.[1] ? Number(match[1]) : match?.[2] ? Math.max(0, bytes.length - Number(match[2])) : 0;
      const end = match?.[1] && match[2] ? Math.min(Number(match[2]), bytes.length - 1) : bytes.length - 1;
      if (!match || (!match[1] && !match[2]) || start > end || start >= bytes.length) {
        headers.set("Content-Range", `bytes */${bytes.length}`);
        return new NextResponse(null, { status: 416, headers });
      }
      headers.set("Content-Range", `bytes ${start}-${end}/${bytes.length}`);
      headers.set("Content-Length", String(end - start + 1));
      return new NextResponse(new Uint8Array(bytes.subarray(start, end + 1)), { status: 206, headers });
    }
    headers.set("Content-Length", String(bytes.length));
    return new NextResponse(new Uint8Array(bytes), { headers });
  } catch (error) {
    const auth = authenticationErrorResponse(error);
    if (auth) return auth;
    return new NextResponse(null, { status: 404 });
  }
}
