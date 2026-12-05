import { readFile, writeFile } from "node:fs/promises";
import {
  detectDuplicateExercises,
  type DuplicateExercise,
} from "../src/lib/catalogue-duplicates";
async function main() {
  const cataloguePath =
    process.argv[2] ?? ".local/catalogue-management/production-before.json";
  const assetsPath =
    process.argv[3] ?? ".local/catalogue-management/production-assets.json";
  const output =
    process.argv[4] ?? ".local/catalogue-management/duplicate-analysis.json";
  const data = JSON.parse(await readFile(cataloguePath, "utf8"));
  const assets = JSON.parse(await readFile(assetsPath, "utf8")) as Array<{
    storagePath: string;
    checksum: string;
  }>;
  const checksums = new Map(assets.map((a) => [a.storagePath, a.checksum]));
  const exercises: DuplicateExercise[] = data.exercises
    .filter(
      (e: { deletedAt?: string; mergedIntoId?: string }) =>
        !e.deletedAt && !e.mergedIntoId,
    )
    .map(
      (
        e: DuplicateExercise & {
          requiredEquipment: Array<{
            equipment: { type: string; slug: string };
          }>;
          equipment?: { type: string };
          media: Array<{ disabled: boolean; storagePath: string }>;
        },
      ) => ({
        ...e,
        equipmentTypes: [
          ...new Set(
            e.requiredEquipment
              .map((r) => r.equipment.type)
              .concat(e.equipment ? [e.equipment.type] : []),
          ),
        ],
        equipmentSlugs: e.requiredEquipment.map((r) => r.equipment.slug),
        mediaChecksums: e.media
          .filter((m) => !m.disabled)
          .flatMap((m) =>
            checksums.has(m.storagePath) ? [checksums.get(m.storagePath)!] : [],
          )
          .sort(),
      }),
    );
  const candidates = detectDuplicateExercises(exercises);
  const names = new Map(exercises.map((e) => [e.id, e.name]));
  const result = {
    source: data.source,
    exportedAt: data.exportedAt,
    readOnly: data.readOnly,
    exercises: exercises.length,
    confidenceCounts: Object.fromEntries(
      ["HIGH", "MEDIUM", "LOW"].map((c) => [
        c,
        candidates.filter((p) => p.confidence === c).length,
      ]),
    ),
    exercisesWithChecksums: exercises.filter((e) => e.mediaChecksums.length)
      .length,
    candidates: candidates.map((c) => ({
      ...c,
      leftName: names.get(c.leftId),
      rightName: names.get(c.rightId),
    })),
  };
  await writeFile(output, JSON.stringify(result, null, 2) + "\n");
  console.log(
    JSON.stringify(
      { ...result, candidates: result.candidates.slice(0, 12) },
      null,
      2,
    ),
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
