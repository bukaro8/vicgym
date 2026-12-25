import { recommendProgression, type ProgressionEvidence } from "./progression";
import type { OfflineSet } from "./offline-types";

/** Preview the next exposure without editing the current workout. Both
 * online and offline workouts use the same stored evidence and completed sets. */
export function progressionAfterExercise(evidence: ProgressionEvidence, sets: OfflineSet[], holdWeight: boolean) {
  const planned = sets.filter((set) => set.setNumber <= evidence.input.plannedSets);
  if (planned.length < evidence.input.plannedSets || planned.some((set) => !set.completedAt)) return null;

  const timed = evidence.input.measurement === "DURATION";
  const loaded = evidence.input.loadType == null || evidence.input.loadType === "KILOGRAM" ||
    evidence.input.loadType === "MACHINE_LEVEL";
  const working = sets.flatMap((set) => {
    const work = timed ? set.actualDurationSeconds : set.actualReps;
    const load = loaded ? set.loadValue ?? set.weightKg : null;
    if (!set.completedAt || work == null || work <= 0 ||
      set.observation?.kind === "WARMUP" || (loaded && evidence.input.loadType != null && load == null)) return [];
    return [{
      number: set.setNumber,
      load,
      work,
      target: timed ? set.targetDurationSeconds ?? undefined : set.targetReps,
      effort: set.effort ?? null,
      observation: set.observation,
    }];
  });
  if (!working.length) return null;

  const date = planned.reduce((latest, set) => set.completedAt! > latest ? set.completedAt! : latest, "");
  return recommendProgression(
    [{ date, plannedSets: evidence.input.plannedSets, sets: working }, ...evidence.history],
    evidence.config,
    { ...evidence.settings, minimumRecoveryHours: 0 },
    { ...evidence.input, asOf: date, holdWeight },
  );
}
