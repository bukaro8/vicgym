import assert from "node:assert/strict";
import { randomFillSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { chromium } from "playwright-core";
import { build } from "esbuild";

async function main() {
  const root = await mkdtemp(path.join(tmpdir(), "vicgym-image-browser-"));
  const browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE ?? (process.platform === "darwin" ? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" : "/usr/bin/google-chrome"), headless: true });
  try {
    const bundled = await build({ entryPoints: ["src/lib/browser-image.ts"], bundle: true, format: "iife", globalName: "ImageTools", write: false });
    const page = await browser.newPage();
    await page.setContent('<input id="file" type="file"/>');
    await page.addScriptTag({ content: bundled.outputFiles[0].text });
    for (const [name, width, height, minimumBytes, format] of [
      ["normal.png", 640, 480, 0, "png"],
      ["over-10mb.png", 2048, 2048, 10_000_000, "png"],
      ["over-25mb.png", 3072, 3072, 25_000_000, "png"],
      ["50mb.png", 4096, 4060, 49_000_000, "png"],
      ["normal.jpg", 1000, 800, 0, "jpeg"],
      ["normal.webp", 1000, 800, 0, "webp"],
    ] as const) {
      const noise = minimumBytes ? randomFillSync(Buffer.alloc(width * height * 3)) : Buffer.alloc(width * height * 3, 128);
      const image = sharp(noise, { raw: { width, height, channels: 3 } });
      const bytes = format === "png" ? await image.png({ compressionLevel: 0 }).toBuffer() : format === "jpeg" ? await image.jpeg().toBuffer() : await image.webp().toBuffer();
      assert(bytes.length >= minimumBytes);
      const file = path.join(root, name); await writeFile(file, bytes);
      await page.locator("#file").setInputFiles(file);
      const result = await page.evaluate(async () => {
        const tools = (window as unknown as { ImageTools: { prepareImage: (file: File, signal: AbortSignal) => Promise<Blob> } }).ImageTools;
        const input = (document.getElementById("file") as HTMLInputElement).files![0];
        const blob = await tools.prepareImage(input, new AbortController().signal);
        const bitmap = await createImageBitmap(blob);
        const result = { size: blob.size, width: bitmap.width, height: bitmap.height, type: blob.type };
        bitmap.close(); return result;
      });
      assert(Math.max(result.width, result.height) <= 1280);
      assert(result.size < 10_000_000); assert.equal(result.type, "image/webp");
      assert(Math.abs(result.width / result.height - width / height) < 0.005);
      console.log(`${name}: ${(bytes.length / 1e6).toFixed(1)} MB original -> ${Math.round(result.size / 1024)} KB, ${result.width}×${result.height}`);
    }
    // Header-level rejection occurs before decoding an excessive raster.
    const huge = await sharp({ create: { width: 6000, height: 5000, channels: 3, background: "white" } }).png().toBuffer();
    const tests = [["excessive.png", huge], ["corrupted.png", Buffer.from("broken")], ["too-large.png", Buffer.alloc(51 * 1024 * 1024)]] as const;
    for (const [name, bytes] of tests) {
      const file = path.join(root, name); await writeFile(file, bytes);
      await page.locator("#file").setInputFiles(file);
      const error = await page.evaluate(async () => {
        const tools = (window as unknown as { ImageTools: { prepareImage: (file: File, signal: AbortSignal) => Promise<Blob> } }).ImageTools;
        try { await tools.prepareImage((document.getElementById("file") as HTMLInputElement).files![0], new AbortController().signal); return ""; }
        catch (error) { return (error as Error).message; }
      });
      assert(error); console.log(`${name}: rejected before upload`);
    }
    console.log("Browser image checks passed. Cloudinary account uploads are a separate environment-dependent smoke test.");
  } finally { await browser.close(); await rm(root, { recursive: true, force: true }); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
