import { afterEach, expect, it, vi } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { mediaFilePath, readStoredMedia } from "./media-storage";

afterEach(() => vi.unstubAllEnvs());
const id = "11111111-2222-4333-8444-555555555555";

it("reads runtime-mounted legacy derivatives without bundling their directory", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "vicgym-legacy-media-"));
  vi.stubEnv("EXERCISE_MEDIA_ROOT", root);
  try {
    for (const suffix of ["-640.webp", "-1280.webp", "-640.avif", "-1280.avif", ".mp4"]) {
      const name = id + suffix;
      await writeFile(path.join(root, name), "legacy media fixture");
      expect(mediaFilePath(name)).toBe(path.join(root, name));
      expect((await readStoredMedia(name)).toString()).toBe("legacy media fixture");
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});
it("rejects traversal, malformed filenames and unsupported types", async () => {
  for (const name of ["../secret", `../${id}-640.webp`, `${id}-640.webp/../../.env`, `${id}-640.webp?x=1`, `${id}.png`, "-------------------------------------640.webp"]) {
    expect(() => mediaFilePath(name)).toThrow("Invalid media filename");
    await expect(readStoredMedia(name)).rejects.toThrow("Invalid media filename");
  }
});
