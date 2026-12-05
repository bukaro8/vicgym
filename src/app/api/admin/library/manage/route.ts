import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { libraryError } from "@/server/library-http";
import {
  previewCatalogueOperation,
  applyCatalogueOperation,
  dismissDuplicate,
} from "@/server/catalogue-management";
const command = z.discriminatedUnion("action", [
  z.object({ action: z.literal("preview"), input: z.unknown() }).strict(),
  z
    .object({ action: z.literal("apply"), operationId: z.string().uuid() })
    .strict(),
  z
    .object({
      action: z.literal("dismiss"),
      pairKey: z.string().max(100),
      reason: z.string().trim().min(1).max(500),
    })
    .strict(),
  z
    .object({
      action: z.literal("restore-suggestion"),
      pairKey: z.string().max(100),
    })
    .strict(),
]);
export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const actor = await requireAdminUser();
    const reader = request.body?.getReader();
    if (!reader)
      return NextResponse.json({ error: "JSON required" }, { status: 400 });
    const chunks: Uint8Array[] = [];
    let bytes = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 100000) {
        await reader.cancel();
        return NextResponse.json(
          { error: "Request too large" },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    const text = new TextDecoder().decode(Buffer.concat(chunks));
    let parsed;
    try {
      parsed = JSON.parse(text);
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const body = command.parse(parsed),
      db = getPrisma();
    const result =
      body.action === "preview"
        ? await previewCatalogueOperation(db, actor, body.input)
        : body.action === "apply"
          ? await applyCatalogueOperation(db, actor, body.operationId)
          : body.action === "dismiss"
            ? await dismissDuplicate(db, actor, body.pairKey, body.reason)
            : await db.exerciseDuplicateDismissal.deleteMany({
                where: { pairKey: body.pairKey },
              });
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return libraryError(error);
  }
}
