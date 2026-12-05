import { beforeEach, describe, it, expect, vi } from "vitest";
const { auth, publish } = vi.hoisted(() => ({
  auth: vi.fn(),
  publish: vi.fn(),
}));
vi.mock("@/server/auth", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/server/auth")>()),
  requireAdminUser: auth,
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/server/programme-builder", () => ({
  createProgrammeDraft: vi.fn(),
  saveProgrammeDraft: vi.fn(),
  previewProgrammeDraft: vi.fn(),
  publishProgrammeDraft: publish,
  archiveProgramme: vi.fn(),
  activateBuilderProgramme: vi.fn(),
  archiveProgrammeDraft: vi.fn(),
}));
import { POST } from "./route";
import { AdminRequiredError } from "@/server/auth";
const id = "11111111-1111-4111-8111-111111111111";
const request = (body: string, origin = "http://localhost") =>
  new Request("http://localhost/api/admin/programmes", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body,
  });
beforeEach(() => {
  vi.clearAllMocks();
  auth.mockResolvedValue({ id, role: "ADMIN" });
});
describe("programme API boundary", () => {
  it("rejects cross-origin writes before authentication", async () => {
    expect(
      (await POST(request('{"action":"create"}', "https://evil.invalid")))
        .status,
    ).toBe(403);
    expect(auth).not.toHaveBeenCalled();
  });
  it("rejects unauthorised callers", async () => {
    auth.mockRejectedValue(
      new AdminRequiredError("Administrator access required"),
    );
    expect((await POST(request('{"action":"create"}'))).status).toBe(403);
  });
  it("requires an explicit publication confirmation", async () => {
    expect(
      (
        await POST(
          request(
            JSON.stringify({ action: "publish", id, revision: 1, token: id }),
          ),
        )
      ).status,
    ).toBe(400);
    expect(publish).not.toHaveBeenCalled();
  });
  it("bounds draft uploads and rejects malformed JSON", async () => {
    expect((await POST(request("x".repeat(1500001)))).status).toBe(413);
    expect((await POST(request("{"))).status).toBe(400);
  });
});
