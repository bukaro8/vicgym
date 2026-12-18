import { expect, it, vi } from "vitest";
import { POST } from "./route";

it("returns a retirement message without a provider call", async () => {
  const fetch = vi.spyOn(globalThis, "fetch");
  try {
    const response = POST();
    expect(response.status).toBe(410);
    expect(response.headers.get("Cache-Control")).toBe("no-store");
    expect(await response.json()).toMatchObject({
      error: expect.stringContaining("replaced"),
    });
    expect(fetch).not.toHaveBeenCalled();
  } finally {
    fetch.mockRestore();
  }
});
