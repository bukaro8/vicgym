import { requireAdminUser } from "@/server/auth";
import { getPrisma } from "@/lib/prisma";
import { ExerciseLibraryManager, type LibraryExercise } from "@/components/exercise-library-manager";
import Link from "next/link";

export const dynamic = "force-dynamic";

export default async function LibraryPage() {
  await requireAdminUser();
  const db = getPrisma();
  const [exercises, muscles, equipment] = await Promise.all([
    db.exercise.findMany({ orderBy: { name: "asc" }, include: { muscles: { include: { muscle: true } }, requiredEquipment: true, media: { orderBy: { sortOrder: "asc" } }, equipment: { include: { media: true } } } }),
    db.muscle.findMany({ orderBy: [{ groupName: "asc" }, { name: "asc" }] }),
    db.equipment.findMany({ orderBy: { name: "asc" } }),
  ]);
  return <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8">
    <Link href="/admin/library/imports" className="mb-5 inline-flex min-h-11 items-center rounded-xl border px-4 text-sm font-semibold">Bulk exercise import</Link>
    <ExerciseLibraryManager exercises={JSON.parse(JSON.stringify(exercises)) as LibraryExercise[]} muscles={muscles.map(({ id, name, groupName }) => ({ id, name, groupName }))} equipment={equipment.map(({ id, name, available }) => ({ id, name, available }))}/>
  </main>;
}
