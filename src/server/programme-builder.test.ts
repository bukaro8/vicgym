import { describe, it, expect, vi } from "vitest";
import {
  saveProgrammeDraft,
  createProgrammeDraft,
  previewProgrammeDraft,
  publishProgrammeDraft,
  archiveProgramme,
  activateBuilderProgramme,
} from "./programme-builder";
const actor = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "admin@example.invalid",
  role: "ADMIN",
} as const;
describe("programme builder authority", () => {
  it("rejects non-admin access before database queries", async () => {
    const db = {} as never,
      user = { ...actor, role: "USER" } as const;
    for (const call of [
      () => createProgrammeDraft(db, user, {}),
      () => saveProgrammeDraft(db, user, actor.id, 1, {}, null),
      () => previewProgrammeDraft(db, user, actor.id, 1, true),
      () => publishProgrammeDraft(db, user, actor.id, 1, actor.id),
      () => archiveProgramme(db, user, actor.id, new Date().toISOString()),
      () => activateBuilderProgramme(db, user, actor.id, actor.id),
    ])
      await expect(call()).rejects.toThrow("Administrator");
  });
  it("does not disclose another administrator's draft", async () => {
    const findFirst = vi.fn().mockResolvedValue(null),
      tx = { programmeDraft: { findFirst } },
      db = { $transaction: (fn: (v: typeof tx) => unknown) => fn(tx) };
    await expect(
      previewProgrammeDraft(db as never, actor, actor.id, 1, false),
    ).rejects.toThrow("Draft not found");
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: actor.id, authorId: actor.id },
    });
  });
});
