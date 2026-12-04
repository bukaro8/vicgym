import type { Prisma } from "@/generated/prisma/client";

/** Call after updating editorial fields/joins in the same transaction. No UI yet. */
export async function publishExerciseRevision(tx: Prisma.TransactionClient, exerciseId: string) {
  const [row] = await tx.$queryRaw<Array<{ id: string }>>`SELECT publish_exercise_revision(${exerciseId}::uuid) AS id`;
  return row.id;
}

/** Prepared ad hoc work may replay after archival. A pin must belong to this identity.
 * Legacy clients have no pin, so use the latest revision available at session start. */
export async function resolvePreparedRevision(
  tx: Prisma.TransactionClient, exerciseId: string, startedAt: Date, revisionId?: string | null,
) {
  let revision = await tx.exerciseRevision.findFirst({
    where: { exerciseId, ...(revisionId ? { id: revisionId } : { createdAt: { lte: startedAt } }) },
    orderBy: { version: "desc" },
  });
  if (!revision && !revisionId) revision = await tx.exerciseRevision.findFirst({
    where: { exerciseId, provenance: "RECONSTRUCTED" }, orderBy: { version: "asc" },
  });
  if (!revision) throw new Error("Prepared exercise revision was not found");
  return revision;
}

export function preparedExercise<T extends { id: string; name: string; loadTrackingType: string; loadEntryMode: string; loadMultiplier: unknown }>(
  exercise: T, revision: { id: string; snapshot: Prisma.JsonValue },
) {
  const snapshot = revision.snapshot as {
    measurementType?: "REPETITIONS" | "DURATION"; defaultDurationSeconds?: number | null;
    name: string; loadTrackingType: T["loadTrackingType"]; loadEntryMode: T["loadEntryMode"]; loadMultiplier: number;
  };
  return { ...exercise, measurementType: snapshot.measurementType ?? "REPETITIONS", defaultDurationSeconds: snapshot.defaultDurationSeconds ?? null, name: snapshot.name, loadTrackingType: snapshot.loadTrackingType,
    loadEntryMode: snapshot.loadEntryMode, loadMultiplier: snapshot.loadMultiplier, exerciseRevisionId: revision.id };
}
