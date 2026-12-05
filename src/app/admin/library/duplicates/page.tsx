import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { loadCatalogueLibrary } from "@/server/catalogue-library";
import {
  detectDuplicateExercises,
  compareExercisePair,
} from "@/lib/catalogue-duplicates";
import { CatalogueDuplicatesManager } from "@/components/catalogue-duplicates-manager";
export const dynamic = "force-dynamic";
export default async function DuplicatesPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  await requireAdminUser();
  const db = getPrisma();
  const [all, dismissals, params] = await Promise.all([
    loadCatalogueLibrary(db),
    db.exerciseDuplicateDismissal.findMany(),
    searchParams,
  ]);
  const exercises = all.filter((e) => !e.mergedIntoId);
  const candidates = detectDuplicateExercises(exercises);
  const selected = typeof params.ids === "string" ? params.ids.split(",") : [];
  const pair = exercises.filter((e) => selected.includes(e.id));
  if (selected.length === 2 && pair.length === 2) {
    const manual = compareExercisePair(pair[0], pair[1]);
    if (!candidates.some((c) => c.pairKey === manual.pairKey))
      candidates.unshift(manual);
  }
  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
      <CatalogueDuplicatesManager
        exercises={exercises}
        candidates={candidates}
        dismissals={dismissals.map((d) => ({
          pairKey: d.pairKey,
          fingerprint: d.fingerprint,
          reason: d.reason,
        }))}
      />
    </main>
  );
}
