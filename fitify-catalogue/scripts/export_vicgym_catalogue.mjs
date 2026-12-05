// Evaluate only the pure catalogue data module; never load Prisma or a seed entrypoint.
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
const result = await build({
  entryPoints: [fileURLToPath(new URL("../../src/data/phase-2-catalogue.ts", import.meta.url))],
  bundle: true, platform: "node", format: "cjs", write: false,
});
const catalogueModule = { exports: {} };
new Function("module", "exports", result.outputFiles[0].text)(catalogueModule, catalogueModule.exports);
const { exerciseSeed, equipmentSeed, muscleSeed } = catalogueModule.exports;
if (!Array.isArray(exerciseSeed) || new Set(exerciseSeed.map(x => x.slug)).size !== exerciseSeed.length)
  throw new Error("Exercise exports are missing or contain duplicate identities");
process.stdout.write(JSON.stringify({ exercises: exerciseSeed.map(x => ({ id: null, loadMultiplier: 1, ...x })), equipment: equipmentSeed, muscles: muscleSeed }));
