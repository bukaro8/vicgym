import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { libraryError } from "@/server/library-http";

export async function PATCH(request: Request) {
  try {
    assertSameOriginJson(request);
    await requireAdminUser();
    const input = z.object({ id: z.string().uuid(), available: z.boolean() }).strict().parse(await request.json());
    const row = await getPrisma().equipment.update({ where: { id: input.id }, data: { available: input.available } });
    return NextResponse.json({ id: row.id, available: row.available });
  } catch (error) { return libraryError(error); }
}
