// @vitest-environment node
import { beforeEach, describe, it, expect, vi } from "vitest";
const mocks = vi.hoisted(() => ({
  requireAdminUser: vi.fn(),
  preview: vi.fn(),
  apply: vi.fn(),
  dismiss: vi.fn(),
}));
vi.mock("@/server/auth", () => ({
  requireAdminUser: mocks.requireAdminUser,
  AuthenticationRequiredError: class AuthenticationRequiredError extends Error {},
  AdminRequiredError: class AdminRequiredError extends Error {},
}));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/server/catalogue-management", () => ({
  previewCatalogueOperation: mocks.preview,
  applyCatalogueOperation: mocks.apply,
  dismissDuplicate: mocks.dismiss,
}));
import { POST } from "./route";
import { AdminRequiredError } from "@/server/auth";
function request(body: string, origin = "https://gym.test") {
  return new Request("https://gym.test/api/admin/library/manage", {
    method: "POST",
    headers: { "Content-Type": "application/json", Origin: origin },
    body,
  });
}
beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_ORIGIN", "https://gym.test");
  mocks.requireAdminUser.mockResolvedValue({ id: "admin", role: "ADMIN" });
});
describe("catalogue management route", () => {
  it("rejects cross-origin requests before catalogue access", async () => {
    expect((await POST(request("{}", "https://evil.test"))).status).toBe(403);
    expect(mocks.preview).not.toHaveBeenCalled();
  });
  it("rejects non-admin sessions before deletion or merge logic", async () => {
    mocks.requireAdminUser.mockRejectedValue(
      new AdminRequiredError("Administrator required"),
    );
    expect((await POST(request("{}"))).status).toBe(403);
    expect(mocks.apply).not.toHaveBeenCalled();
  });
  it("limits body size without trusting Content-Length", async () => {
    expect((await POST(request("x".repeat(100001)))).status).toBe(413);
    expect(mocks.preview).not.toHaveBeenCalled();
  });
});
