import assert from "node:assert/strict";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { build } from "esbuild";
import { chromium } from "playwright-core";

async function main() {
  const packagePath = resolve(process.argv[2] ?? "fitify-catalogue/packages/fitify-approved-338-v1.zip");
  const bundled = await build({ entryPoints: ["src/lib/bulk-exercise-zip.ts"], bundle: true, format: "iife", globalName: "BulkTools", write: false });
  const server = createServer((_request, response) => {
    response.setHeader("Content-Type", "text/html; charset=utf-8");
    response.setHeader("Content-Security-Policy", "default-src 'self'; script-src 'self' 'unsafe-inline'; img-src 'self' blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'");
    response.end('<input id="file" type="file"/>');
  });
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const address = server.address(); assert(address && typeof address !== "string");
  const origin = `http://127.0.0.1:${address.port}`;
  let browser;
  try {
    browser = await chromium.launch({ executablePath: process.env.CHROME_EXECUTABLE ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", headless: true });
    const page = await browser.newPage();
    await page.route("**/*", (route) => route.request().url().startsWith(origin) ? route.continue() : route.abort());
    await page.goto(origin); await page.addScriptTag({ content: bundled.outputFiles[0].text });
    await page.locator("#file").setInputFiles(packagePath);
    const result = await page.evaluate(async () => {
      const tools = (window as unknown as { BulkTools: { openBulkPackage: typeof import("../src/lib/bulk-exercise-zip").openBulkPackage } }).BulkTools;
      const file = (document.getElementById("file") as HTMLInputElement).files![0];
      let checked = 0;
      const opened = await tools.openBulkPackage(file, (n) => { checked = n; });
      const result = { exercises: opened.manifest.exercises.length, checkedMedia: checked, packageHash: opened.hash, existing: opened.manifest.exercises.filter((e) => e.input.exerciseId).length };
      await opened.close(); return result;
    });
    assert.equal(result.exercises, 338); assert.equal(result.checkedMedia, 676); assert.equal(result.existing, 27);
    console.log(JSON.stringify(result, null, 2));
    console.log("Validated all 676 ZIP media entries in Chrome, including CRC/SHA-256, full image decoding and MP4 metadata decoding under the production-equivalent CSP. No external network requests or uploads.");
  } finally { await browser?.close(); await new Promise<void>((done, reject) => server.close((e) => e ? reject(e) : done())); }
}
main().catch((error: unknown) => { console.error(error); process.exitCode = 1; });
