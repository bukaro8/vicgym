import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  assertSameOriginJson,
  RequestPolicyError,
} from "@/lib/http/same-origin";
import { authenticationErrorResponse } from "@/lib/http/auth-response";
import { getPrisma } from "@/lib/prisma";
import { requireApiUser } from "@/server/auth";
import {
  changeMemberProgramme,
  memberAction,
  MemberConflict,
} from "@/server/member-programme";

export async function POST(request: Request) {
  try {
    assertSameOriginJson(request);
    const actor = await requireApiUser();
    if (actor.role !== "USER")
      return Response.json(
        { error: "Member account required." },
        { status: 403 },
      );
    const input = memberAction.parse(await request.json());
    const result = await changeMemberProgramme(getPrisma(), actor, input);
    if (input.action !== "options") {
      revalidatePath("/programme");
      revalidatePath("/");
      revalidatePath("/workouts");
    }
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    const auth = authenticationErrorResponse(error);
    if (auth) return auth;
    if (error instanceof RequestPolicyError || error instanceof MemberConflict)
      return Response.json(
        { error: error.message },
        { status: error instanceof RequestPolicyError ? error.status : 409 },
      );
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return Response.json(
        { error: "Check the training values and try again." },
        { status: 400 },
      );
    return Response.json(
      {
        error:
          "Could not confirm the change. Refresh Programme before retrying.",
      },
      { status: 409 },
    );
  }
}
