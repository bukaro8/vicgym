import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { assertSameOriginJson } from "@/lib/http/same-origin";
import { libraryError } from "@/server/library-http";
import { getCoachingProfile, saveCoachingProfile } from "@/server/coaching-profile";
type Context = {
    params: Promise<{
        userId: string;
    }>;
};
const headers = { "Cache-Control": "no-store" };
export async function GET(_r: Request, c: Context) { try {
    const actor = await requireAdminUser(), { userId } = await c.params;
    z.uuid().parse(userId);
    return NextResponse.json(await getCoachingProfile(getPrisma(), actor, userId), { headers });
}
catch (e) {
    return libraryError(e);
} }
export async function PUT(r: Request, c: Context) { try {
    assertSameOriginJson(r);
    const actor = await requireAdminUser(), { userId } = await c.params;
    z.uuid().parse(userId);
    const reader = r.body?.getReader();
    if (!reader)
        return NextResponse.json({ error: "JSON required" }, { status: 400, headers });
    let size = 0;
    const chunks: Uint8Array[] = [];
    for (;;) {
        const { value, done } = await reader.read();
        if (done)
            break;
        size += value.length;
        if (size > 100000) {
            await reader.cancel();
            return NextResponse.json({ error: "Profile too large" }, { status: 413, headers });
        }
        chunks.push(value);
    }
    let json;
    try {
        json = JSON.parse(new TextDecoder().decode(Buffer.concat(chunks)));
    }
    catch {
        return NextResponse.json({ error: "Invalid JSON" }, { status: 400, headers });
    }
    const body = z.object({ profile: z.unknown(), updatedAt: z.string().datetime().nullable() }).strict().parse(json);
    return NextResponse.json(await saveCoachingProfile(getPrisma(), actor, userId, body.profile, body.updatedAt), { headers });
}
catch (e) {
    return libraryError(e);
} }
