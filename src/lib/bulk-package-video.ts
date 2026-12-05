/** Decode local container metadata before any upload; provider verification remains authoritative for codecs. */
export async function validatePackageVideo(file: File, signal?: AbortSignal) {
  const url = URL.createObjectURL(file), video = document.createElement("video");
  try {
    await new Promise<void>((resolve, reject) => {
      const finish = (error?: Error) => {
        clearTimeout(timer); signal?.removeEventListener("abort", abort);
        video.onloadedmetadata = video.onerror = null;
        if (error) reject(error); else resolve();
      };
      const abort = () => finish(new DOMException("Cancelled", "AbortError"));
      const timer = setTimeout(() => finish(new Error(`Video metadata could not be read: ${file.name}`)), 15000);
      video.onloadedmetadata = () => {
        if (!Number.isFinite(video.duration) || video.duration < 0.5 || video.videoWidth < 1 || video.videoHeight < 1) finish(new Error(`Invalid or too-short MP4: ${file.name}`));
        else finish();
      };
      video.onerror = () => finish(new Error(`Corrupted or unsupported MP4: ${file.name}`));
      signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) { abort(); return; }
      video.preload = "metadata"; video.muted = true; video.src = url;
    });
  } finally { video.removeAttribute("src"); video.load(); URL.revokeObjectURL(url); }
}
