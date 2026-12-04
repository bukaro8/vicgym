import { NextResponse } from "next/server";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { previewLibraryExercise, publishLibraryExercise } from "@/server/exercise-library";
import { libraryError } from "@/server/library-http";

export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const actor = await requireAdminUser();
    if (Number(request.headers.get("content-length")) > 30000) return NextResponse.json({ error: "Request too large" }, { status: 413 });
    const raw = await request.text();
    if (raw.length > 30000) return NextResponse.json({ error: "Request too large" }, { status: 413 });
    let body;
    try { body = JSON.parse(raw); } catch { return NextResponse.json({ error: "Invalid JSON" }, { status: 400 }); }
    if (!body || typeof body !== "object") return NextResponse.json({ error: "Invalid request" }, { status: 400 });
    if (!["preview", "publish"].includes(body.action)) return NextResponse.json({ error: "Choose preview or publish" }, { status: 400 });
    const result = body.action === "preview" ? await previewLibraryExercise(getPrisma(), actor, body.input) :
      await publishLibraryExercise(getPrisma(), actor, body.input);
    return NextResponse.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) { return libraryError(error); }
}
