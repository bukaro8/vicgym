import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { libraryError } from "@/server/library-http";
import { approveBulkItems, checkpointBulkAssets, failBulkItem, listBulkImports, previewBulkImport, publishBulkItem } from "@/server/bulk-exercise-import";
import { MAX_MANIFEST_BYTES } from "@/lib/bulk-exercise-package";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), manifest: z.unknown() }).strict(),
  z.object({ action: z.literal("approve"), ids: z.array(z.string().uuid()).min(1).max(500), acknowledgeDuplicates: z.boolean() }).strict(),
  z.object({ action: z.literal("assets"), itemId: z.string().uuid(), assets: z.object({ imageAssetId: z.string().uuid().optional(), videoAssetId: z.string().uuid().optional() }).strict() }).strict(),
  z.object({ action: z.literal("publish"), itemId: z.string().uuid(), replaceExistingMedia: z.boolean() }).strict(),
  z.object({ action: z.literal("failure"), itemId: z.string().uuid(), error: z.string().max(500) }).strict(),
]);
export async function GET() {
  try { return NextResponse.json(await listBulkImports(getPrisma(), await requireAdminUser()), { headers: { "Cache-Control": "no-store" } }); }
  catch (error) { return libraryError(error); }
}
export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const actor = await requireAdminUser();
    const reader = request.body?.getReader();
    if (!reader) return NextResponse.json({ error: "JSON body required" }, { status: 400 });
    const chunks: Uint8Array[] = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > MAX_MANIFEST_BYTES) { await reader.cancel(); return NextResponse.json({ error: "Metadata exceeds 2 MiB" }, { status: 413 }); }
      chunks.push(value);
    }
    const bytes = new Uint8Array(size); let offset = 0;
    for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.length; }
    let raw;
    try { raw = JSON.parse(new TextDecoder().decode(bytes)); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
    const body = command.parse(raw), db = getPrisma();
    const result = body.action === "preview" ? await previewBulkImport(db, actor, body.manifest) :
      body.action === "approve" ? await approveBulkItems(db, actor, body.ids, body.acknowledgeDuplicates) :
      body.action === "assets" ? await checkpointBulkAssets(db, actor, body.itemId, body.assets) :
      body.action === "failure" ? await failBulkItem(db, actor, body.itemId, body.error) :
      await publishBulkItem(db, actor, body.itemId, body.replaceExistingMedia);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return libraryError(error); }
}
