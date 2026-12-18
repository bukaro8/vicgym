import { z } from "zod";
import {
  assertSameOriginJson,
  RequestPolicyError,
} from "@/lib/http/same-origin";
import { authenticationErrorResponse } from "@/lib/http/auth-response";
import { getPrisma } from "@/lib/prisma";
import { requireApiUser } from "@/server/auth";
import {
  coachingRequest,
  CoachingUnavailable,
  requestTrainingCoaching,
} from "@/server/openai-training";

export async function POST(request: Request) {
  const headers = { "Cache-Control": "no-store" };
  try {
    assertSameOriginJson(request);
    const { id } = await requireApiUser();
    const body = await request.text();
    if (body.length > 8192)
      return Response.json(
        { error: "Question is too long." },
        { status: 413, headers },
      );
    return Response.json(
      await requestTrainingCoaching(
        getPrisma(),
        id,
        coachingRequest.parse(JSON.parse(body)),
      ),
      { headers },
    );
  } catch (error) {
    const auth = authenticationErrorResponse(error);
    if (auth) return auth;
    if (
      error instanceof CoachingUnavailable ||
      error instanceof RequestPolicyError
    )
      return Response.json(
        { error: error.message },
        { status: error.status, headers },
      );
    if (error instanceof z.ZodError || error instanceof SyntaxError)
      return Response.json(
        { error: "Please check the coaching request." },
        { status: 400, headers },
      );
    return Response.json(
      { error: "Coaching is temporarily unavailable." },
      { status: 503, headers },
    );
  }
}
