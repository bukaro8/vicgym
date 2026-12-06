import type { Prisma } from "@/generated/prisma/client";

type MuscleClassification = { role: string; muscle: { id?: string; slug: string; name: string } };

/** Null pins occur only in legacy fixtures/clients. An empty pinned mapping stays empty. */
export function revisionMuscles(
  revision: { snapshot: Prisma.JsonValue } | null | undefined,
  legacy: MuscleClassification[],
): MuscleClassification[] {
  if (!revision) return legacy;
  const snapshot = revision.snapshot as { muscles?: MuscleClassification[] };
  return snapshot.muscles ?? [];
}

export function catalogueGuidance(exercise: {
  instructions?: string | null;
  aliases?: string[];
  techniqueGuidance?: string | null;
  measurementType?: string; defaultDurationSeconds?: number | null;
  defaultRestSeconds?: number;
  defaultTargetReps?: number;
  requiredEquipment?: Array<{ equipment: { name: string } }>;
}) {
  return [
    exercise.aliases?.length ? `alternative names: ${exercise.aliases.join(", ")}` : "",
    exercise.requiredEquipment?.length ? `requires ${exercise.requiredEquipment.map((item) => item.equipment.name).join(" and ")}` : "",
    exercise.instructions ? `instructions: ${exercise.instructions}` : "",
    exercise.techniqueGuidance ? `technique: ${exercise.techniqueGuidance}` : "",
    exercise.measurementType === "DURATION" ? `default duration: ${exercise.defaultDurationSeconds}s (use targetDurationSeconds, omit targetReps)` : exercise.defaultTargetReps !== undefined ? `default reps: ${exercise.defaultTargetReps}` : "",
    exercise.defaultRestSeconds !== undefined ? `default rest: ${exercise.defaultRestSeconds}s` : "",
  ].filter(Boolean).join(" · ");
}

export function revisionRepMode(revision:{snapshot:Prisma.JsonValue}|null|undefined,fallback?:string){
 const value=revision?(revision.snapshot as {repMode?:string}).repMode:fallback;
 return value==="PER_SIDE"?"PER_SIDE" as const:"TOTAL" as const;
}
