import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { ExerciseLibraryManager } from "@/components/exercise-library-manager";
import Link from "next/link";
import { loadCatalogueLibrary } from "@/server/catalogue-library";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  const actor = await requireAdminUser();
  const db = getPrisma();
  const [exercises, muscles, equipment] = await Promise.all([
    loadCatalogueLibrary(db),
    db.muscle.findMany({ orderBy: [{ groupName: "asc" }, { name: "asc" }] }),
    db.equipment.findMany({ orderBy: { name: "asc" } }),
  ]);
  return <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
    <Link href="/admin/library/imports" className="mb-5 inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-semibold">Bulk exercise import</Link>
    <ExerciseLibraryManager exercises={exercises} ownerId={actor.id} muscles={muscles.map(({ id, name, groupName }) => ({ id, name, groupName }))} equipment={equipment.map(({ id, name, available }) => ({ id, name, available }))}/>
  </main>;
}
