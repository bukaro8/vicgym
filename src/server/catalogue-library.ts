import type { PrismaClient } from "@/generated/prisma/client";
import type { LibraryExercise } from "@/components/exercise-library-manager";
import type { DuplicateExercise } from "@/lib/catalogue-duplicates";

export type CatalogueEntry = LibraryExercise &
  DuplicateExercise & {
    sources: string[];
    equipmentNames: string[];
    usage: { programmes: number; workouts: number };
    deletedAt?: string | null;
    mergedIntoId?: string | null;
  };
export async function loadCatalogueLibrary(db: PrismaClient) {
  const [rows, assets, sources] = await Promise.all([
    db.exercise.findMany({
      where: { deletedAt: null },
      orderBy: { name: "asc" },
      include: {
        muscles: { include: { muscle: true } },
        requiredEquipment: { include: { equipment: true } },
        media: { orderBy: { sortOrder: "asc" } },
        equipment: { include: { media: true } },
        _count: { select: { workoutExercises: true, exerciseSessions: true } },
      },
    }),
    db.catalogueAsset.findMany({
      where: { checksum: { not: null } },
      select: { storagePath: true, checksum: true },
    }),
    db.bulkExerciseSource.findMany({
      select: { exerciseId: true, source: true },
    }),
  ]);
  const checksums = new Map(assets.map((a) => [a.storagePath, a.checksum!]));
  const redirects = new Map(rows.map((e) => [e.id, e.mergedIntoId]));
  const provenance = new Map<string, Set<string>>();
  for (const source of sources) {
    const owners = [source.exerciseId, redirects.get(source.exerciseId)].filter(
      (id): id is string => !!id,
    );
    for (const id of owners) {
      if (!provenance.has(id)) provenance.set(id, new Set());
      provenance.get(id)!.add(source.source);
    }
  }
  return rows.map((e) => ({
    ...JSON.parse(JSON.stringify(e)),
    sources: [...(provenance.get(e.id) ?? [])].sort(),
    equipmentNames: e.requiredEquipment.map((r) => r.equipment.name),
    equipmentSlugs: e.requiredEquipment.map((r) => r.equipment.slug),
    equipmentTypes: [
      ...new Set(
        e.requiredEquipment
          .map((r) => r.equipment.type)
          .concat(e.equipment ? [e.equipment.type] : []),
      ),
    ],
    mediaChecksums: e.media
      .filter((m) => !m.disabled)
      .flatMap((m) =>
        checksums.has(m.storagePath) ? [checksums.get(m.storagePath)!] : [],
      )
      .sort(),
    usage: {
      programmes: e._count.workoutExercises,
      workouts: e._count.exerciseSessions,
    },
  })) as CatalogueEntry[];
}
