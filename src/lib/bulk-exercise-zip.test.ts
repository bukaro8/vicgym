// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BlobWriter, TextReader, Uint8ArrayReader, ZipWriter } from "@zip.js/zip.js";
import { readFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { validLibraryInput } from "@/test/library-fixture";
import { bulkManifestSchema, exerciseNameKey } from "./bulk-exercise-package";
import { mediaHash, openBulkPackage } from "./bulk-exercise-zip";
vi.mock("./bulk-package-video", () => ({ validatePackageVideo: vi.fn() }));
const mp4 = new Uint8Array([0,0,0,16,102,116,121,112,105,115,111,109,0,0,0,0]);
async function manifest() {
  return { format: "vicgym-exercises-v1", name: "Fixture", source: "fixture", exercises: [{ sourceId: "exercise-1", sourceUrl: "https://example.test/exercise", input: validLibraryInput, primaryMuscle: "chest", secondaryMuscles: [], equipment: [], video: { path: "media/demo.mp4", bytes: mp4.length, sha256: await mediaHash(new Blob([mp4])) } }] };
}
async function zip(data: unknown, path = "media/demo.mp4", bytes = mp4, level = 0) {
  const writer = new ZipWriter(new BlobWriter(), { useWebWorkers: false, useCompressionStream: true });
  await writer.add("manifest.json", new TextReader(JSON.stringify(data)), { level });
  await writer.add(path, new Uint8ArrayReader(bytes), { level });
  return writer.close();
}
beforeEach(() => { vi.stubGlobal("createImageBitmap", vi.fn().mockResolvedValue({ close: vi.fn() })); });
describe("local ZIP package validation", () => {
  it("validates all media and retains exact identity associations", async () => {
    const progress = vi.fn(), data = await manifest();
    const opened = await openBulkPackage(await zip(data), progress);
    expect(opened.manifest.exercises[0].sourceId).toBe("exercise-1");
    expect(await (await opened.read("media/demo.mp4")).arrayBuffer()).toEqual(mp4.buffer);
    expect(progress).toHaveBeenLastCalledWith(1, 1, "media/demo.mp4");
    await opened.close();
  });
  it("rejects checksum corruption before staging an import", async () => {
    const data = await manifest(); data.exercises[0].video.sha256 = "0".repeat(64);
    await expect(openBulkPackage(await zip(data), vi.fn())).rejects.toThrow("checksum");
  });
  it("supports ordinary deflated ZIP packages as well as stored media", async () => {
    const opened = await openBulkPackage(await zip(await manifest(), "media/demo.mp4", mp4, 6), vi.fn());
    expect(opened.manifest.exercises).toHaveLength(1);
    await opened.close();
  });
  it("rejects path traversal and unknown archive files", async () => {
    await expect(openBulkPackage(await zip(await manifest(), "../unsafe.mp4"), vi.fn())).rejects.toThrow("Unsafe");
    await expect(openBulkPackage(await zip(await manifest(), "media/unknown.mp4"), vi.fn())).rejects.toThrow("Missing");
  });
  it("rejects duplicate IDs, duplicate slugs and staged media references", async () => {
    const data = await manifest(); data.exercises.push({ ...data.exercises[0] });
    expect(bulkManifestSchema.safeParse(data).success).toBe(false);
    const bad = await manifest(); Object.assign(bad.exercises[0].input, { image: { action: "remove" } });
    expect(bulkManifestSchema.safeParse(bad).success).toBe(false);
  });
  it("cancels without any server request", async () => {
    const abort = new AbortController(); abort.abort();
    await expect(openBulkPackage(await zip(await manifest()), vi.fn(), abort.signal)).rejects.toThrow("Cancelled");
  });
  it("keeps equipment and variation words during duplicate detection", () => {
    expect(exerciseNameKey("DB Shoulder Presses")).not.toBe(exerciseNameKey("Machine Shoulder Press"));
    expect(exerciseNameKey("Bodyweight Calf Raises")).not.toBe(exerciseNameKey("Weighted Calf Raises"));
  });
  it.skipIf(!existsSync("fitify-catalogue/packages/fitify-approved-338-v1.zip"))("validates the entire prepared 338-record Fitify ZIP, every hash and every association", async () => {
    const bytes = await readFile("fitify-catalogue/packages/fitify-approved-338-v1.zip");
    const opened = await openBulkPackage(new Blob([bytes]), vi.fn());
    expect(opened.manifest.exercises).toHaveLength(338);
    expect(opened.manifest.exercises.filter((r) => !!r.input.exerciseId)).toHaveLength(27);
    expect(new Set(opened.manifest.exercises.map((r) => r.sourceId)).size).toBe(338);
    await opened.close();
  });
});
