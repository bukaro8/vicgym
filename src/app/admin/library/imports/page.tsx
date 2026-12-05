import { requireAdminUser } from "@/server/auth";
import { BulkExerciseImporter } from "@/components/bulk-exercise-importer";

export const dynamic = "force-dynamic";
export default async function BulkImportPage() {
  await requireAdminUser();
  return <main className="mx-auto w-full max-w-6xl px-4 py-7 sm:px-8"><BulkExerciseImporter /></main>;
}
