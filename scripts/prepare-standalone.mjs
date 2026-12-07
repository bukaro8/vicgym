import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

// Next copies environment files independently of outputFileTracingExcludes.
// Keep only the server, traced runtime dependencies and explicitly shipped assets.
const runtimeEntries = new Set([".next", "node_modules", "package.json", "server.js", "src", "public"]);

export async function prepareStandalone(projectRoot) {
  const standaloneRoot = path.join(projectRoot, ".next", "standalone");
  for (const entry of await readdir(standaloneRoot)) {
    if (!runtimeEntries.has(entry)) {
      await rm(path.join(standaloneRoot, entry), { recursive: true, force: true });
    }
  }
  await mkdir(path.join(standaloneRoot, ".next"), { recursive: true });
  await Promise.all([
    cp(path.join(projectRoot, "public"), path.join(standaloneRoot, "public"), { recursive: true, force: true }),
    cp(path.join(projectRoot, ".next", "static"), path.join(standaloneRoot, ".next", "static"), { recursive: true, force: true }),
  ]);
}

if (process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url) {
  await prepareStandalone(process.cwd());
  console.log("Prepared standalone runtime with public/static assets and runtime-only root entries.");
}
