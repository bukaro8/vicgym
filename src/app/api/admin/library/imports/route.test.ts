// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ requireAdminUser: vi.fn(), previewBulkImport: vi.fn(), listBulkImports: vi.fn() }));
vi.mock("@/server/auth", () => ({ requireAdminUser: mocks.requireAdminUser, AdminRequiredError: class AdminRequiredError extends Error {}, AuthenticationRequiredError: class AuthenticationRequiredError extends Error {} }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({}) }));
vi.mock("@/server/bulk-exercise-import", () => ({ ...mocks, approveBulkItems: vi.fn(), checkpointBulkAssets: vi.fn(), publishBulkItem: vi.fn(), failBulkItem: vi.fn() }));
import { POST } from "./route";
import { AdminRequiredError } from "@/server/auth";
function request(body: string, origin = "https://gym.test") { return new Request("https://gym.test/api/admin/library/imports", { method: "POST", headers: { "Content-Type": "application/json", Origin: origin }, body }); }
beforeEach(() => { vi.clearAllMocks(); vi.stubEnv("APP_ORIGIN", "https://gym.test"); mocks.requireAdminUser.mockResolvedValue({ id: "admin", role: "ADMIN" }); });
describe("bulk import route", () => {
  it("rejects cross-origin requests without invoking catalogue logic", async () => {
    expect((await POST(request('{}', "https://evil.test"))).status).toBe(403);
    expect(mocks.previewBulkImport).not.toHaveBeenCalled();
  });
  it("requires administrator authentication before parsing packages", async () => {
    mocks.requireAdminUser.mockRejectedValue(new AdminRequiredError("Administrator required"));
    expect((await POST(request('{}'))).status).toBe(403);
    expect(mocks.previewBulkImport).not.toHaveBeenCalled();
  });
  it("limits metadata even without a Content-Length header", async () => {
    expect((await POST(request('x'.repeat(2 * 1024 * 1024 + 1)))).status).toBe(413);
    expect(mocks.previewBulkImport).not.toHaveBeenCalled();
  });
  it("previews only metadata and disables caching", async () => {
    mocks.previewBulkImport.mockResolvedValue({ id: "batch" });
    const response = await POST(request(JSON.stringify({ action: "preview", manifest: { name: "test" } })));
    expect(response.status).toBe(200); expect(response.headers.get("Cache-Control")).toBe("no-store");
  });
});
