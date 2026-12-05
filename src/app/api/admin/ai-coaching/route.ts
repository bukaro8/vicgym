import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { libraryError } from "@/server/library-http";
import {
  exportAiCoachingContext,
  validateAiCoachingProgramme,
  importAiCoachingDraft,
  aiDraftSummary,
} from "@/server/ai-coaching";
import { AiProgrammeValidationError } from "@/lib/ai-programme";
const command = z
  .object({
    action: z.enum(["validate", "import"]),
    traineeId: z.string().uuid(),
    mode:z.enum(["create","review"]).optional(),
    baseVersionId:z.string().uuid().nullable().optional(),
    json: z.string().min(2).max(1_000_000),
  })
  .strict();
const headers = { "Cache-Control": "no-store" };
export async function GET(request: Request) {
  try {
    const actor = await requireAdminUser();
    const id = z
      .string()
      .uuid()
      .parse(new URL(request.url).searchParams.get("traineeId"));
    return NextResponse.json(
      await exportAiCoachingContext(getPrisma(), actor, id, z.enum(["create","review"]).parse(new URL(request.url).searchParams.get("mode")??"create")),
      { headers },
    );
  } catch (e) {
    return libraryError(e);
  }
}
export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const actor = await requireAdminUser();
    const reader = request.body?.getReader();
    if (!reader)
      return NextResponse.json(
        { error: "JSON required" },
        { status: 400, headers },
      );
    let bytes = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.length;
      if (bytes > 2_100_000) {
        await reader.cancel();
        return NextResponse.json(
          { error: "Upload exceeds the 1 MB programme JSON limit." },
          { status: 413, headers },
        );
      }
      chunks.push(value);
    }
    let decoded;
    try {
      decoded = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    } catch {
      return NextResponse.json(
        { error: "Invalid request JSON." },
        { status: 400, headers },
      );
    }
    const body = command.parse(decoded),
      db = getPrisma();
    return NextResponse.json(
      body.action === "validate"
        ? {
            valid: true,
            ...aiDraftSummary(
              await validateAiCoachingProgramme(
                db,
                actor,
                body.traineeId,
                body.json,
                {mode:body.mode,baseVersionId:body.baseVersionId},
              ),
            ),
          }
        : await importAiCoachingDraft(db, actor, body.traineeId, body.json,{mode:body.mode,baseVersionId:body.baseVersionId}),
      { headers },
    );
  } catch (e) {
    if (e instanceof AiProgrammeValidationError)
      return NextResponse.json({ error: e.message }, { status: 400, headers });
    return libraryError(e);
  }
}
