import type { Prisma } from "@/generated/prisma/client";
import { LibraryConflict } from "./exercise-library";

/** Future selections only. Historical/queued workout revision pins never use redirects. */
export async function preferredExercise(
  tx: Pick<Prisma.TransactionClient, "exercise">,
  id: string,
) {
  const seen = new Set<string>();
  for (let i = 0; i < 20; i++) {
    if (seen.has(id)) throw new LibraryConflict("Exercise redirect cycle");
    seen.add(id);
    const exercise = await tx.exercise.findUnique({
      where: { id },
      include: {
        equipment: true,
        requiredEquipment: { include: { equipment: true } },
      },
    });
    if (!exercise || exercise.deletedAt)
      throw new LibraryConflict(
        "Exercise was permanently removed from the catalogue",
      );
    if (!exercise.mergedIntoId) return exercise;
    id = exercise.mergedIntoId;
  }
  throw new LibraryConflict("Exercise redirect chain is too long");
}
