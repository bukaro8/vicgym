import { inspectVideo, prepareImage } from "./browser-image";

export type UploadedAsset = { id: string; storagePath: string; byteSize: number; durationSeconds?: number | null };
export type UploadProgress = { stage: "preparing" | "uploading" | "processing"; percent?: number };
async function command(action: "begin" | "finish", input: unknown, signal: AbortSignal) {
  const response = await fetch("/api/admin/library/assets", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, input }), signal });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error ?? "Upload verification failed");
  return result;
}
function directUpload(url: string, fields: Record<string, unknown>, file: Blob, signal: AbortSignal, progress: (value: UploadProgress) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    const cleanup = () => signal.removeEventListener("abort", abort);
    if (signal.aborted) { reject(new DOMException("Upload cancelled", "AbortError")); return; }
    signal.addEventListener("abort", abort, { once: true });
    xhr.open("POST", url);
    xhr.timeout = 240000;
    xhr.upload.onprogress = (event) => progress(event.lengthComputable ? { stage: event.loaded === event.total ? "processing" : "uploading", percent: Math.round(event.loaded / event.total * 100) } : { stage: "uploading" });
    xhr.onload = () => {
      cleanup();
      // A lost response or duplicate retry may still have stored the public ID. Verification decides.
      let duplicate = false;
      try { duplicate = /already exists/i.test(JSON.parse(xhr.responseText).error?.message ?? ""); } catch { /* A provider/network failure can return a non-JSON body. */ }
      if ((xhr.status >= 200 && xhr.status < 300) || ((xhr.status === 400 || xhr.status === 409) && duplicate)) resolve();
      else reject(new Error("Cloudinary rejected the file. It may be corrupted, unsupported or over your account limits."));
    };
    xhr.onerror = xhr.ontimeout = () => { cleanup(); reject(new Error("Upload interrupted. Retry to resume verification without duplicating the asset.")); };
    xhr.onabort = () => { cleanup(); reject(new DOMException("Upload cancelled", "AbortError")); };
    const data = new FormData();
    for (const [key, value] of Object.entries(fields)) data.set(key, String(value));
    data.set("file", file, file.type === "image/webp" ? "exercise.webp" : "exercise.mp4");
    progress({ stage: "uploading", percent: 0 });
    xhr.send(data);
  });
}
function wait(signal: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    const abort = () => { clearTimeout(timer); reject(new DOMException("Upload cancelled", "AbortError")); };
    const timer = setTimeout(() => { signal.removeEventListener("abort", abort); resolve(); }, 5000);
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) { signal.removeEventListener("abort", abort); abort(); }
  });
}
export async function uploadCloudinary(file: File, kind: "IMAGE" | "VIDEO", signal: AbortSignal, progress: (value: UploadProgress) => void): Promise<UploadedAsset> {
  progress({ stage: "preparing" });
  const blob = kind === "IMAGE" ? await prepareImage(file, signal) : (await inspectVideo(file), file);
  if (signal.aborted) throw new DOMException("Upload cancelled", "AbortError");
  const checksum = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", await blob.arrayBuffer())), (value) => value.toString(16).padStart(2, "0")).join("");
  const begin = await command("begin", { kind, checksum, filename: file.name.slice(0, 200) }, signal);
  if (begin.asset) return begin.asset;
  // On retry, recover a completed provider upload before sending bytes again.
  if (begin.recover !== false) {
    const recovered = await command("finish", { uploadId: begin.uploadId }, signal);
    if (recovered.asset) return recovered.asset;
  }
  await directUpload(begin.url, begin.fields, blob, signal, progress);
  progress({ stage: "processing" });
  for (let attempt = 0; attempt < 12; attempt++) {
    const finished = await command("finish", { uploadId: begin.uploadId }, signal);
    if (finished.asset) return finished.asset;
    await wait(signal);
  }
  throw new Error("Cloudinary is still processing. Retry shortly to verify the same upload.");
}
