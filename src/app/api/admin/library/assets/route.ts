import { NextResponse } from "next/server";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { beginCloudinaryUpload, finishCloudinaryUpload } from "@/server/cloudinary-media";
import { libraryError } from "@/server/library-http";

export const runtime = "nodejs";
export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const actor = await requireAdminUser();
    if (Number(request.headers.get("content-length")) > 4096) return NextResponse.json({ error: "Request too large" }, { status: 413 });
    const text = await request.text();
    if (text.length > 4096) return NextResponse.json({ error: "Request too large" }, { status: 413 });
    let body;
    try { body = JSON.parse(text); } catch { return NextResponse.json({ error: "Invalid request" }, { status: 400 }); }
    if (!body || !["begin", "finish"].includes(body.action)) return NextResponse.json({ error: "Invalid upload action" }, { status: 400 });
    const result = body.action === "begin" ? await beginCloudinaryUpload(getPrisma(), actor, body.input) : await finishCloudinaryUpload(getPrisma(), actor, body.input);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return libraryError(error); }
}
