// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
const mocks = vi.hoisted(() => ({ admin: vi.fn(), begin: vi.fn(), finish: vi.fn(), create: vi.fn() }));
vi.mock("@/server/auth", async (original) => ({ ...await original<typeof import("@/server/auth")>(), requireAdminUser: mocks.admin }));
vi.mock("@/lib/prisma", () => ({ getPrisma: () => ({ catalogueAsset: { create: mocks.create } }) }));
vi.mock("@/server/cloudinary-media", () => ({ beginCloudinaryUpload: mocks.begin, finishCloudinaryUpload: mocks.finish }));
import { AdminRequiredError, AuthenticationRequiredError } from "@/server/auth";
import { POST as upload } from "@/app/api/admin/library/assets/route";
import { POST as library } from "@/app/api/admin/library/route";

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("APP_ORIGIN", "https://gym.example.com");
  mocks.admin.mockResolvedValue({ id: "actor", role: "ADMIN" });
});

describe("library HTTP boundaries", () => {
  it("rejects anonymous users and non-admins before processing uploads", async () => {
    for (const [error, status] of [[new AuthenticationRequiredError(), 401], [new AdminRequiredError(), 403]] as const) {
      mocks.admin.mockRejectedValueOnce(error);
      const response = await upload(new Request("https://gym.example.com/api/admin/library/assets", { method: "POST", headers: { Origin: "https://gym.example.com", "Content-Type": "application/json" } }));
      expect(response.status).toBe(status);
    }
    expect(mocks.begin).not.toHaveBeenCalled();
  });
  it("rejects cross-origin requests and oversized bodies", async () => {
    const cross = await upload(new Request("https://gym.example.com/api/admin/library/assets", { method: "POST", headers: { Origin: "https://evil.example", "Content-Type": "application/json" } }));
    expect(cross.status).toBe(403);
    const large = await upload(new Request("https://gym.example.com/api/admin/library/assets", { method: "POST", headers: { Origin: "https://gym.example.com", "Content-Type": "application/json", "Content-Length": String(70 * 1024 * 1024) } }));
    expect(large.status).toBe(413);
    expect(mocks.begin).not.toHaveBeenCalled();
  });
  it("returns signed metadata without accepting large multipart files", async () => {
    mocks.begin.mockResolvedValue({ uploadId: "upload", fields: { signature: "signed" } });
    const response = await upload(new Request("https://gym.example.com/api/admin/library/assets", { method: "POST", headers: { Origin: "https://gym.example.com", "Content-Type": "application/json" }, body: JSON.stringify({ action: "begin", input: { kind: "IMAGE" } }) }));
    expect(response.status).toBe(200);
    expect(mocks.begin).toHaveBeenCalled();
    const multipart = await upload(new Request("https://gym.example.com/api/admin/library/assets", { method: "POST", headers: { Origin: "https://gym.example.com", "Content-Type": "multipart/form-data" } }));
    expect(multipart.status).toBe(415);
  });
  it("rejects non-admin publication", async () => {
    mocks.admin.mockRejectedValueOnce(new AdminRequiredError());
    const response = await library(new Request("https://gym.example.com/api/admin/library", { method: "POST", headers: { Origin: "https://gym.example.com", "Content-Type": "application/json" }, body: "{}" }));
    expect(response.status).toBe(403);
  });
});
