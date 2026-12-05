import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { libraryError } from "@/server/library-http";
import {
  createProgrammeDraft,
  saveProgrammeDraft,
  previewProgrammeDraft,
  publishProgrammeDraft,
  archiveProgramme,
  activateBuilderProgramme,
  archiveProgrammeDraft,
} from "@/server/programme-builder";
const id = z.string().uuid(),
  revision = z.number().int().positive();
const command = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("create"),
      programId: id.optional(),
      sourceDraftId: id.optional(),
      duplicate: z.boolean().optional(),
      traineeId: id.nullable().optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("save"),
      id,
      revision,
      document: z.unknown(),
      traineeId: id.nullable(),
    })
    .strict(),
  z
    .object({
      action: z.literal("preview"),
      id,
      revision,
      activate: z.boolean(),
      expectedActiveVersionId:id.optional(),
    })
    .strict(),
  z
    .object({
      action: z.literal("publish"),
      id,
      revision,
      token: id,
      confirmation: z.literal("PUBLISH_PROGRAMME"),
    })
    .strict(),
  z
    .object({
      action: z.literal("archive-programme"),
      id,
      updatedAt: z.string().datetime(),
      confirmation: z.literal("ARCHIVE_PROGRAMME"),
    })
    .strict(),
  z
    .object({
      action: z.literal("activate"),
      id,
      versionId: id,
      confirmation: z.literal("ACTIVATE_PROGRAMME"),
    })
    .strict(),
  z
    .object({
      action: z.literal("archive-draft"),
      id,
      revision,
      confirmation: z.literal("ARCHIVE_DRAFT"),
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
    let size = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 1500000) {
        await reader.cancel();
        return NextResponse.json(
          { error: "Programme draft is too large" },
          { status: 413 },
        );
      }
      chunks.push(value);
    }
    let raw;
    try {
      raw = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }
    const body = command.parse(raw),
      db = getPrisma();
    let result;
    switch (body.action) {
      case "create":
        result = await createProgrammeDraft(db, actor, body);
        break;
      case "save":
        result = await saveProgrammeDraft(
          db,
          actor,
          body.id,
          body.revision,
          body.document,
          body.traineeId,
        );
        break;
      case "preview":
        result = await previewProgrammeDraft(
          db,
          actor,
          body.id,
          body.revision,
          body.activate,
          body.expectedActiveVersionId,
        );
        break;
      case "publish":
        result = await publishProgrammeDraft(
          db,
          actor,
          body.id,
          body.revision,
          body.token,
        );
        break;
      case "archive-programme":
        result = await archiveProgramme(db, actor, body.id, body.updatedAt);
        break;
      case "activate":
        result = await activateBuilderProgramme(
          db,
          actor,
          body.id,
          body.versionId,
        );
        break;
      case "archive-draft":
        result = await archiveProgrammeDraft(db, actor, body.id, body.revision);
        break;
    }
    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return libraryError(error);
  }
}
