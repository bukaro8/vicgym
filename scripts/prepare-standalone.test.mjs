import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, writeFile, readdir, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { prepareStandalone } from "./prepare-standalone.mjs";

test("standalone packaging removes environment files and unrelated project files while retaining runtime assets", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "vicgym-packaging-"));
  const standalone = path.join(root, ".next", "standalone");
  try {
    for (const dir of ["public/media", ".next/static", ".next/standalone/node_modules/runtime", ".next/standalone/src/generated"]) {
      await mkdir(path.join(root, dir), { recursive: true });
    }
    for (const file of [".env", ".env.production", ".env.local", "README.md", "Dockerfile", "private-key.pem"]) {
      await writeFile(path.join(standalone, file), "test-only fixture");
    }
    for (const dir of ["docs", "scripts", "gym-pictures", ".local", ".git"]) {
      await mkdir(path.join(standalone, dir));
    }
    await writeFile(path.join(standalone, "server.js"), "runtime");
    await writeFile(path.join(standalone, "package.json"), "{}");
    await writeFile(path.join(root, "public/media/image.webp"), "image fixture");
    await writeFile(path.join(root, ".next/static/client.js"), "client fixture");
    await prepareStandalone(root);
    assert.deepEqual((await readdir(standalone)).sort(), [".next", "node_modules", "package.json", "public", "server.js", "src"]);
    assert.equal(await readFile(path.join(standalone, "public/media/image.webp"), "utf8"), "image fixture");
    assert.equal(await readFile(path.join(standalone, ".next/static/client.js"), "utf8"), "client fixture");
    await prepareStandalone(root);
    assert.equal(await readFile(path.join(standalone, "server.js"), "utf8"), "runtime");
  } finally { await rm(root, { recursive: true, force: true }); }
});
