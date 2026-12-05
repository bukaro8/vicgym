// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./browser-image", () => ({ inspectVideo: vi.fn().mockResolvedValue(undefined), prepareImage: vi.fn().mockResolvedValue(new Blob(["compressed"], { type: "image/webp" })) }));
import { uploadCloudinary } from "./cloudinary-upload";

class FakeXHR {
  static mode = "success";
  upload = { onprogress: () => {} };
  status = 200; responseText = "{}";
  onload = () => {}; onerror = () => {}; ontimeout = () => {}; onabort = () => {};
  open = vi.fn(); timeout = 0;
  abort() { this.onabort(); }
  send = vi.fn(() => {
    if (FakeXHR.mode === "inflight") return;
    if (FakeXHR.mode === "interrupted") this.onerror();
    else if (FakeXHR.mode === "corrupted") { this.status = 400; this.responseText = '{"error":{"message":"Invalid image"}}'; this.onload(); }
    else this.onload();
  });
}
beforeEach(() => { vi.clearAllMocks(); FakeXHR.mode = "success"; vi.stubGlobal("XMLHttpRequest", FakeXHR); });
describe("direct upload recovery", () => {
  const file = new File(["mp4"], "Gemini.mp4");
  const asset = { id: "asset", storagePath: "https://res.cloudinary.com/demo/video/upload/v1/vicgym/v1/id.mp4" };
  it("uploads directly, then trusts only server-confirmed metadata", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ uploadId: "ticket", url: "https://api.cloudinary.com/upload", fields: { signature: "signature" } }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pending: true }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ asset }) });
    vi.stubGlobal("fetch", fetch);
    expect(await uploadCloudinary(file, "VIDEO", new AbortController().signal, vi.fn())).toEqual(asset);
    for (const [, request] of fetch.mock.calls) expect(typeof request.body).toBe("string");
  });
  it("deduplicates a retried upload that already reached the provider", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ uploadId: "ticket" }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ asset }) }));
    expect(await uploadCloudinary(file, "VIDEO", new AbortController().signal, vi.fn())).toEqual(asset);
  });
  it("avoids an unnecessary provider metadata lookup for a new upload intent", async () => {
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ uploadId: "ticket", recover: false, url: "https://api.cloudinary.com/upload", fields: {} }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ asset }) });
    vi.stubGlobal("fetch", fetch);
    expect(await uploadCloudinary(file, "VIDEO", new AbortController().signal, vi.fn())).toEqual(asset);
    expect(fetch).toHaveBeenCalledTimes(2);
  });
  it("reports interrupted and corrupted uploads without replacing published media", async () => {
    for (const mode of ["interrupted", "corrupted"]) {
      FakeXHR.mode = mode;
      vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ uploadId: "ticket", url: "https://api.cloudinary.com/upload", fields: {} }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ pending: true }) }));
      await expect(uploadCloudinary(file, "VIDEO", new AbortController().signal, vi.fn())).rejects.toThrow(mode === "corrupted" ? "rejected" : "interrupted");
    }
  });
  it("aborts an in-flight direct transfer", async () => {
    FakeXHR.mode = "inflight";
    const controller = new AbortController();
    const fetch = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ uploadId: "ticket", url: "https://api.cloudinary.com/upload", fields: {} }) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ pending: true }) });
    vi.stubGlobal("fetch", fetch);
    const result = uploadCloudinary(file, "VIDEO", controller.signal, vi.fn());
    const rejected = expect(result).rejects.toThrow("cancelled");
    await vi.waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
    controller.abort();
    await rejected;
  });
  it("cancels without making a server publication call", async () => {
    const controller = new AbortController(); controller.abort();
    const fetch = vi.fn(); vi.stubGlobal("fetch", fetch);
    await expect(uploadCloudinary(file, "VIDEO", controller.signal, vi.fn())).rejects.toThrow("cancelled");
    expect(fetch).not.toHaveBeenCalled();
  });
});
