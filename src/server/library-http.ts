import { NextResponse } from "next/server";
import { z } from "zod";
import { AdminRequiredError } from "@/server/auth";
import { authenticationErrorResponse } from "@/lib/http/auth-response";
import { RequestPolicyError } from "@/lib/http/same-origin";
import { LibraryConflict } from "./exercise-library";
import { MediaValidationError } from "./media-storage";

export function libraryError(error: unknown) {
  const auth = authenticationErrorResponse(error);
  if (auth) return auth;
  if (error instanceof AdminRequiredError) return NextResponse.json({ error: error.message }, { status: 403 });
  if (error instanceof RequestPolicyError) return NextResponse.json({ error: error.message }, { status: error.status });
  if (error instanceof z.ZodError) return NextResponse.json({ error: error.issues.map((item) => item.message).join(". ") }, { status: 400 });
  if (error instanceof LibraryConflict) return NextResponse.json({ error: error.message }, { status: 409 });
  if (error instanceof MediaValidationError) return NextResponse.json({ error: error.message }, { status: 400 });
  if (typeof error === "object" && error && "code" in error && ["P2002", "P2034"].includes(String(error.code))) {
    return NextResponse.json({ error: "The library changed concurrently. Reload and preview again." }, { status: 409 });
  }
  console.error("Exercise library request failed", { name: error instanceof Error ? error.name : "UnknownError" });
  return NextResponse.json({ error: "Exercise library request failed" }, { status: 500 });
}
