import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  auth: vi.fn(),
  export: vi.fn(),
  validate: vi.fn(),
  import: vi.fn(),
}));
vi.mock("@/server/auth", async (original) => ({
  ...(await original<typeof import("@/server/auth")>()),
  requireAdminUser: mocks.auth,
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/server/ai-coaching", () => ({
  exportAiCoachingContext: mocks.export,
  validateAiCoachingProgramme: mocks.validate,
  importAiCoachingDraft: mocks.import,
  aiDraftSummary: () => ({ exerciseCount: 1 }),
}));
import { GET, POST } from "./route";
import { AdminRequiredError } from "@/server/auth";
import { AiProgrammeValidationError } from "@/lib/ai-programme";
const id = "11111111-1111-4111-8111-111111111111";
const req = (body: unknown, origin = "http://localhost") =>
  new Request("http://localhost/api/admin/ai-coaching", {
    method: "POST",
    headers: { Origin: origin, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
beforeEach(() => {
  vi.clearAllMocks();
  mocks.auth.mockResolvedValue({ id, role: "ADMIN" });
});
describe("AI coaching route permissions and validation", () => {
  it("denies trainee context exports and imports", async () => {
    mocks.auth.mockRejectedValue(
      new AdminRequiredError("Administrator access required"),
    );
    expect(
      (
        await GET(
          new Request(`http://localhost/api/admin/ai-coaching?traineeId=${id}`),
        )
      ).status,
    ).toBe(403);
    expect(
      (await POST(req({ action: "import", traineeId: id, json: "{}" }))).status,
    ).toBe(403);
    expect(mocks.import).not.toHaveBeenCalled();
    expect(mocks.export).not.toHaveBeenCalled();
  });
  it("rejects cross-origin mutations before data access", async () => {
    expect((await POST(req({}, "https://evil.invalid"))).status).toBe(403);
    expect(mocks.auth).not.toHaveBeenCalled();
  });
  it("returns actionable errors and never imports a validation request", async () => {
    mocks.validate.mockRejectedValue(
      new AiProgrammeValidationError(
        "days.0.exercises.0: wrong load convention",
      ),
    );
    const r = await POST(
      req({ action: "validate", traineeId: id, json: "{}" }),
    );
    expect(r.status).toBe(400);
    expect((await r.json()).error).toContain("wrong load convention");
    expect(mocks.import).not.toHaveBeenCalled();
  });
  it("imports only through the draft service and disables caching", async () => {
    mocks.import.mockResolvedValue({ draftId: id, reused: false });
    const r = await POST(req({ action: "import", traineeId: id, json: "{}" }));
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(mocks.validate).not.toHaveBeenCalled();
    expect(mocks.import).toHaveBeenCalled();
  });
});
