import { BlobReader, ZipReader, type FileEntry } from "@zip.js/zip.js";
import { bulkManifestSchema, MAX_MANIFEST_BYTES, MAX_PACKAGE_BYTES, packagePath, type BulkManifest } from "./bulk-exercise-package";
import { imageDimensions, inspectVideo } from "./browser-image";
import { validatePackageVideo } from "./bulk-package-video";

export async function mediaHash(blob: Blob) {
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())), (n) => n.toString(16).padStart(2, "0")).join("");
}
export type OpenBulkPackage = { manifest: BulkManifest; hash: string; read: (path: string, signal?: AbortSignal) => Promise<File>; close: () => Promise<void> };

async function readEntry(entry: FileEntry, limit: number, signal?: AbortSignal): Promise<Blob> {
  let size = 0;
  const chunks: ArrayBuffer[] = [];
  await entry.getData(new WritableStream<Uint8Array>({ write(chunk) {
    size += chunk.byteLength;
    if (size > limit) throw new Error(`Expanded ZIP entry exceeds its limit: ${entry.filename}`);
    chunks.push(Uint8Array.from(chunk).buffer);
  } }), { signal, checkSignature: true, useWebWorkers: false, useCompressionStream: true });
  if (size !== entry.uncompressedSize) throw new Error(`ZIP size mismatch: ${entry.filename}`);
  return new Blob(chunks);
}
export async function openBulkPackage(file: Blob, progress: (completed: number, total: number, name: string) => void, signal?: AbortSignal): Promise<OpenBulkPackage> {
  if (!file.size || file.size > MAX_PACKAGE_BYTES) throw new Error("Choose a ZIP package below 512 MiB");
  const reader = new ZipReader(new BlobReader(file), { useWebWorkers: false });
  try {
    if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
    const entries = await reader.getEntries();
    if (entries.length > 1200) throw new Error("Too many ZIP entries");
    const files = new Map<string, FileEntry>();
    let totalBytes = 0;
    for (const entry of entries) {
      if (entry.directory) continue;
      if (entry.filename !== "manifest.json" && !packagePath.safeParse(entry.filename).success || entry.symlink || entry.encrypted || entry.executable) throw new Error(`Unsafe ZIP entry: ${entry.filename}`);
      if (files.has(entry.filename)) throw new Error(`Duplicate ZIP entry: ${entry.filename}`);
      const limit = entry.filename === "manifest.json" ? MAX_MANIFEST_BYTES : 100_000_000;
      if (!Number.isSafeInteger(entry.uncompressedSize) || entry.uncompressedSize < 1 || entry.uncompressedSize > limit) throw new Error(`ZIP entry too large or empty: ${entry.filename}`);
      totalBytes += entry.uncompressedSize;
      if (totalBytes > MAX_PACKAGE_BYTES) throw new Error("Expanded ZIP exceeds 512 MiB");
      files.set(entry.filename, entry);
    }
    const manifestEntry = files.get("manifest.json");
    if (!manifestEntry) throw new Error("ZIP must contain manifest.json at its root");
    // Production CSP forbids eval; Zod's optional JIT fast path is unnecessary here.
    const manifest = bulkManifestSchema.parse(JSON.parse(await (await readEntry(manifestEntry, MAX_MANIFEST_BYTES, signal)).text()), { jitless: true });
    const media = new Map(manifest.exercises.flatMap((r) => [r.image, r.video].filter((m) => !!m).map((m) => [m.path, m] as const)));
    if (files.size !== media.size + 1) throw new Error("ZIP contains unreferenced files");
    let completed = 0;
    const read = async (path: string, abort = signal) => {
      const meta = media.get(path), entry = files.get(path);
      if (!meta || !entry || entry.uncompressedSize !== meta.bytes) throw new Error(`Missing or mismatched media: ${path}`);
      const blob = await readEntry(entry, meta.bytes, abort);
      if (await mediaHash(blob) !== meta.sha256) throw new Error(`Media checksum mismatch: ${path}`);
      return new File([blob], path.split("/").pop()!, { type: /\.mp4$/i.test(path) ? "video/mp4" : /\.png$/i.test(path) ? "image/png" : /\.webp$/i.test(path) ? "image/webp" : "image/jpeg" });
    };
    for (const [path] of media) {
      if (signal?.aborted) throw new DOMException("Cancelled", "AbortError");
      progress(completed, media.size, path);
      const mediaFile = await read(path);
      if (mediaFile.type === "video/mp4") { await inspectVideo(mediaFile); await validatePackageVideo(mediaFile, signal); }
      else {
        const { width, height } = imageDimensions(new Uint8Array(await mediaFile.slice(0, 1024 * 1024).arrayBuffer()));
        if (width < 1 || height < 1 || width * height > 25_000_000 || Math.max(width, height) > 8192) throw new Error(`Excessive image dimensions: ${path}`);
        const bitmap = await createImageBitmap(mediaFile);
        bitmap.close();
      }
      progress(++completed, media.size, path);
    }
    return { manifest, hash: await mediaHash(new Blob([JSON.stringify(manifest)])), read, close: () => reader.close() };
  } catch (error) { await reader.close(); throw error; }
}
