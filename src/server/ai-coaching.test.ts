import { describe, it, expect } from "vitest";
import {
  exportAiCoachingContext,
  validateAiCoachingProgramme,
  importAiCoachingDraft,
} from "./ai-coaching";
describe("AI coaching service boundaries", () => {
  it("rejects non-admin calls before touching the database", async () => {
    const user = { id: "x", email: "x@example.invalid", role: "USER" } as const;
    for (const call of [
      () => exportAiCoachingContext({} as never, user, "x"),
      () => validateAiCoachingProgramme({} as never, user, "x", "{}"),
      () => importAiCoachingDraft({} as never, user, "x", "{}"),
    ])
      await expect(call()).rejects.toThrow("Administrator");
  });
});
