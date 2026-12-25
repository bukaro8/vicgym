import type { SetObservation } from "./training-config";
import type { SetEffortValue } from "./set-effort";

export type RecordedSet = {
  number: number;
  load: number | null;
  work: number;
  target?: number;
  restSeconds?: number;
  effort: SetEffortValue | null;
  observation?: SetObservation | null;
};

export type TrainingExposure = {
  date: string;
  plannedSets?: number;
  baselineOnly?: boolean;
  sets: RecordedSet[];
};
export type Comparison =
  | "Increased resistance"
  | "More work at the same resistance"
  | "Improved at similar effort"
  | "Reduced performance"
  | "Stable performance"
  | "Insufficient comparable data";

const weekMs = 7 * 86400000;

/** Select a single recorded set. Keep work and effort attached to the same resistance. */
export function strongestSet(sets: RecordedSet[]) {
  return sets.reduce<RecordedSet | null>(
    (best, set) =>
      !best ||
      (set.load ?? 0) > (best.load ?? 0) ||
      (set.load === best.load && set.work > best.work)
        ? set
        : best,
    null,
  );
}

export function compareTraining(
  current: RecordedSet | null,
  previous: RecordedSet | null,
): Comparison {
  if (
    !current ||
    !previous ||
    (current.load === null) !== (previous.load === null)
  )
    return "Insufficient comparable data";
  const load = (current.load ?? 0) - (previous.load ?? 0);
  const work = current.work - previous.work;
  if ((load > 0 && work < 0) || (load < 0 && work > 0))
    return "Insufficient comparable data";
  if (load > 0 || work > 0) {
    if (current.effort && current.effort === previous.effort)
      return "Improved at similar effort";
    return load > 0
      ? "Increased resistance"
      : "More work at the same resistance";
  }
  if (load < 0 || work < 0) return "Reduced performance";
  return "Stable performance";
}

export function analyseTraining(exposures: TrainingExposure[], asOf: string) {
  const history = exposures
    .map((e) => ({
      ...e,
      sets: e.sets.filter((set) => set.observation?.kind !== "WARMUP"),
    }))
    .filter((e) => e.sets.length)
    .sort((a, b) => b.date.localeCompare(a.date));
  const last = history[0] ?? null;
  const latest = strongestSet(last?.sets ?? []);
  const previous = strongestSet(history[1]?.sets ?? []);
  let run = 0;
  if (latest?.load != null) {
    for (const session of history) {
      if (strongestSet(session.sets)?.load !== latest.load) break;
      run++;
    }
  }
  return {
    asOf,
    last,
    first: history.at(-1)
      ? {
          date: history.at(-1)!.date,
          best: strongestSet(history.at(-1)!.sets)!,
        }
      : null,
    sessionCount: history.length,
    bestByLoad: Object.fromEntries(
      history
        .flatMap((e) => e.sets)
        .reduce(
          (best, s) =>
            best.set(
              String(s.load),
              Math.max(best.get(String(s.load)) ?? 0, s.work),
            ),
          new Map<string, number>(),
        ),
    ),
    latest,
    previous,
    comparison: compareTraining(latest, previous),
    workingRun: run ? { sessions: run, since: history[run - 1].date } : null,
    record: strongestSet(history.flatMap((e) => e.sets)),
    workRecord: history.reduce<number | null>(
      (best, e) => e.sets.reduce((max, s) => Math.max(max ?? 0, s.work), best),
      null,
    ),
    recentEffort: history
      .flatMap((e) =>
        e.sets.filter((s) => s.effort).map((s) => ({ date: e.date, ...s })),
      )
      .slice(0, 6),
    trend: history
      .filter((e) => Date.parse(e.date) >= Date.parse(asOf) - 12 * weekMs)
      .reverse()
      .map((e) => ({ date: e.date, ...strongestSet(e.sets)! })),
  };
}

export type TrainingInsights = ReturnType<typeof analyseTraining>;

export function trainingTrend(insights: TrainingInsights, weeks: 4 | 8 | 12) {
  return insights.trend.filter(
    (e) => Date.parse(e.date) >= Date.parse(insights.asOf) - weeks * weekMs,
  );
}
