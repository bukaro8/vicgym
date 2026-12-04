export const MAX_IMAGE_ORIGINAL = 50 * 1024 * 1024;
export const MAX_IMAGE_PIXELS = 25_000_000;
export const MAX_VIDEO_ORIGINAL = 100_000_000;
const HEADER_BYTES = 1024 * 1024;
export class ImageProcessingError extends Error {}

export function imageDimensions(bytes: Uint8Array): { width: number; height: number; format: string } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (start: number, count: number) => String.fromCharCode(...bytes.subarray(start, start + count));
  if (bytes.length >= 24 && ascii(1, 3) === "PNG" && view.getUint32(0) === 0x89504e47 && ascii(12, 4) === "IHDR") {
    return { width: view.getUint32(16), height: view.getUint32(20), format: "png" };
  }
  if (bytes.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    for (let offset = 12; offset + 8 <= bytes.length;) {
      const tag = ascii(offset, 4), length = view.getUint32(offset + 4, true), p = offset + 8;
      if (tag === "VP8X" && p + 10 <= bytes.length) {
        if (bytes[p] & 2) throw new ImageProcessingError("Animated WebP is not supported");
        return { width: 1 + bytes[p + 4] + (bytes[p + 5] << 8) + (bytes[p + 6] << 16), height: 1 + bytes[p + 7] + (bytes[p + 8] << 8) + (bytes[p + 9] << 16), format: "webp" };
      }
      if (tag === "VP8L" && p + 5 <= bytes.length && bytes[p] === 0x2f) {
        const bits = view.getUint32(p + 1, true);
        return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1, format: "webp" };
      }
      if (tag === "VP8 " && p + 10 <= bytes.length && ascii(p + 3, 3) === "\x9d\x01\x2a") {
        return { width: view.getUint16(p + 6, true) & 0x3fff, height: view.getUint16(p + 8, true) & 0x3fff, format: "webp" };
      }
      if (length < 1) break;
      offset = p + length + (length % 2);
    }
  }
  if (bytes.length >= 4 && bytes[0] === 0xff && bytes[1] === 0xd8) {
    let p = 2;
    while (p + 4 <= bytes.length) {
      if (bytes[p++] !== 0xff) break;
      while (bytes[p] === 0xff) p++;
      const marker = bytes[p++];
      if (p + 2 > bytes.length) break;
      if (marker === 0xd9 || marker === 0xda) break;
      const length = view.getUint16(p);
      if (length < 2) break;
      if ([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf].includes(marker) && p + 7 <= bytes.length) {
        return { width: view.getUint16(p + 5), height: view.getUint16(p + 3), format: "jpeg" };
      }
      p += length;
    }
  }
  throw new ImageProcessingError("Cannot read image dimensions. Choose a valid static PNG, JPEG or WebP with a standard header.");
}

export async function inspectImage(file: Blob) {
  if (!file.size || file.size > MAX_IMAGE_ORIGINAL) throw new ImageProcessingError("Choose an image up to 50 MB.");
  // Inspect a bounded header before allowing the browser to decode the raster.
  const dimensions = imageDimensions(new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer()));
  if (!dimensions.width || !dimensions.height || dimensions.width > 16384 || dimensions.height > 16384 || dimensions.width * dimensions.height > MAX_IMAGE_PIXELS) {
    throw new ImageProcessingError("Image dimensions exceed the safe 25-megapixel limit. Resize the original before selecting it.");
  }
  return dimensions;
}

function aborted(signal: AbortSignal) { if (signal.aborted) throw new DOMException("Upload cancelled", "AbortError"); }
export async function prepareImage(file: File, signal: AbortSignal): Promise<Blob> {
  const dimensions = await inspectImage(file);
  aborted(signal);
  const deviceMemory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  if (deviceMemory && deviceMemory <= 2 && dimensions.width * dimensions.height > 12_000_000) throw new ImageProcessingError("This device may not have enough memory. Resize the image to 12 megapixels or use a computer.");
  let bitmap: ImageBitmap | undefined;
  let canvas: HTMLCanvasElement | undefined;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    aborted(signal);
    // Recompute from the oriented bitmap. Never crop, stretch, recolour or apply anatomical effects.
    const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
    canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale)); canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext("2d", { alpha: true, colorSpace: "srgb" });
    if (!context) throw new ImageProcessingError("Image processing is unavailable in this browser.");
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    let output: Blob | null = null;
    for (const quality of [0.9, 0.84, 0.78]) {
      aborted(signal);
      output = await new Promise<Blob | null>((resolve) => canvas!.toBlob(resolve, "image/webp", quality));
      if (!output) throw new ImageProcessingError("The browser could not compress this image.");
      if (output.size <= 300 * 1024) break;
    }
    aborted(signal);
    if (output?.type !== "image/webp") throw new ImageProcessingError("This browser cannot export WebP. Use a current browser or another device.");
    if (!output || output.size >= 10_000_000) throw new ImageProcessingError("This browser could not create an image below Cloudinary's 10 MB limit.");
    return output;
  } catch (error) {
    if (error instanceof ImageProcessingError || (error instanceof DOMException && error.name === "AbortError")) throw error;
    throw new ImageProcessingError("Image decoding failed or the browser ran out of memory. Try a smaller original or another device.");
  } finally {
    bitmap?.close();
    if (canvas) { canvas.width = 1; canvas.height = 1; }
  }
}

export async function inspectVideo(file: File) {
  if (!file.size || file.size > MAX_VIDEO_ORIGINAL) throw new ImageProcessingError("Choose an MP4 below Cloudinary's 100 MB upload limit.");
  const header = new Uint8Array(await file.slice(0, 16).arrayBuffer());
  if (String.fromCharCode(...header.subarray(4, 8)) !== "ftyp") throw new ImageProcessingError("Choose a valid MP4 file.");
}
