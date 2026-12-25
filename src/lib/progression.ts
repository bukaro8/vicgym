import { progressionDefaults, trainingMethodologyVersion } from "./training-methodology";
import type {
  ExerciseTrainingConfig,
  TrainingSettings,
} from "./training-config";
import type { RecordedSet, TrainingExposure } from "./training-performance";

export const progressionLabels = {
  weight: "Increase weight",
  reps: "Increase repetitions",
  maintain: "Maintain current performance",
  rest: "Adjust rest",
  reduce: "Consider reducing resistance",
  insufficient: "Insufficient training history",
} as const;
export type ProgressionCategory = keyof typeof progressionLabels;
type SetSuggestion = {
  number: number;
  load: number | null;
  work: number;
  decision: string;
  category: ProgressionCategory;
  reason: string;
  applicable: boolean;
};
export type Progression = ReturnType<typeof recommendProgression>;

function hasReserve(set: RecordedSet, minimumRir: number) {
  if (set.observation?.discomfort && set.observation.discomfort !== "NONE")
    return false;
  if (set.effort === "HARD") return false;
  if (set.observation?.rir != null) return set.observation.rir >= minimumRir;
  return set.effort === "EASY";
}

type ProgressionInput = {
  asOf: string;
  restSeconds: number;
  plannedSets: number;
  objective: TrainingSettings["objective"];
  loadType?: string | null;
  measurement: string;
  restriction?: string;
  reviewRestriction?: boolean;
  holdWeight?: boolean;
};
type ProgressionSettings = Pick<TrainingSettings, "loadIncreaseExposures" | "minimumRir" | "maxKgStepPercent" | "breakDays" | "minimumRecoveryHours" | "recovery" | "recoveryAt">;

export type ProgressionEvidence = {
  history: TrainingExposure[];
  config?: ExerciseTrainingConfig;
  settings: ProgressionSettings;
  input: ProgressionInput;
};

export function recentWorkingHistory(history: TrainingExposure[], asOf: string) {
  return history
    .map((exposure) => ({
      ...exposure,
      sets: exposure.sets.filter(
        (set) => Number.isInteger(set.work) && set.work > 0 &&
          set.observation?.kind !== "WARMUP",
      ),
    }))
    .filter((exposure) => exposure.sets.length && Date.parse(exposure.date) <= Date.parse(asOf))
    .sort((a, b) => b.date.localeCompare(a.date));
}

export function recommendProgression(
  history: TrainingExposure[],
  config: ExerciseTrainingConfig | undefined,
  settings: ProgressionSettings,
  input: ProgressionInput,
) {
  const cutoff = Date.parse(input.asOf);
  const recent = recentWorkingHistory(history, input.asOf);
  const working = recent
    .filter((exposure) => !exposure.sets.some((set) => set.observation?.deload))
    .slice(0, progressionDefaults.exposureWindow);
  const latest = working[0];
  const hours = latest ? (cutoff - Date.parse(latest.date)) / 3600000 : null;
  const recoveryAge = settings.recoveryAt
    ? cutoff - Date.parse(settings.recoveryAt)
    : Infinity;
  const discomfort = recent[0]?.sets.some(
    (set) =>
      set.observation?.discomfort && set.observation.discomfort !== "NONE",
  );
  const baselineHold = input.restriction ??
    (discomfort ? "Discomfort was recorded. Review this exercise before using the previous workload." : null);
  const recoveryReason = baselineHold ??
    (recoveryAge >= 0 && recoveryAge < 86400000 &&
          (settings.recovery === "TIRED" || settings.recovery === "DELOAD")
        ? "Your recovery check-in pauses increases for this exercise."
        : hours != null && hours >= settings.breakDays * 24
          ? "After a training break, confirm the previous workload before increasing it."
          : hours != null && hours < settings.minimumRecoveryHours
            ? "The interval since the last workout for this exercise is short."
            : null);
  const objectiveRange = progressionDefaults.repRanges[input.objective];
  const minimum = config?.minReps ?? objectiveRange[0];
  const maximum = config?.maxReps ?? objectiveRange[1];
  const machine = input.loadType === "MACHINE_LEVEL";
  const kilograms = input.loadType === "KILOGRAM" || input.loadType == null;
  const weighted = kilograms || machine;
  const timed = input.measurement === "DURATION";
  const levels = [...new Set(config?.loads ?? [])]
    .filter((load) => !machine || Number.isInteger(load))
    .sort((a, b) => a - b);
  const pattern = config?.pattern ?? "STRAIGHT";
  const qualifying = working.slice(0, settings.loadIncreaseExposures);
  const enough = working.length >= settings.loadIncreaseExposures;
  const planned = latest?.sets.filter((set) => set.number <= input.plannedSets) ?? [];
  const readyForWeight = enough && planned.length === input.plannedSets && qualifying.every((exposure) =>
    !exposure.baselineOnly && (exposure.plannedSets ?? exposure.sets.length) === input.plannedSets &&
    planned.every((set) => exposure.sets.some((previous) =>
      previous.number === set.number && previous.load === set.load &&
      previous.work >= Math.max(maximum, previous.target ?? 0) &&
      (previous.effort === "EASY" || previous.effort === "MODERATE") &&
      (previous.observation?.rir == null || previous.observation.rir >= settings.minimumRir) &&
      (!previous.observation?.discomfort || previous.observation.discomfort === "NONE"),
    )),
  );
  const sets = (latest?.sets ?? [])
    .filter((s) => s.number <= input.plannedSets)
    .map((s): SetSuggestion => {
      const result = (
        category: ProgressionCategory,
        reason: string,
        applicable = true,
        load = s.load,
        work = s.work,
      ) => ({
        number: s.number,
        load,
        work,
        category,
        decision: progressionLabels[category],
        reason,
        applicable,
      });
      if (baselineHold) return result("maintain", baselineHold, false);
      const loadsIndex = s.load == null ? -1 : levels.indexOf(s.load);
      if (weighted && s.load !== null && levels.length && loadsIndex < 0) {
        const lower = levels.filter((level) => level < s.load!).at(-1);
        return lower === undefined
          ? result("maintain", "Confirm a supported starting resistance in Training.", false)
          : result("reduce", "The last resistance is outside the configured settings. This uses the next lower available setting.", true, lower, s.work);
      }
      if (recoveryReason) return result("maintain", recoveryReason, false);
      if (!enough)
        return result("insufficient", "More comparable exposures are needed before increasing the workload.", false);
      const prior = working.map((e) =>
        e.sets.find((set) => set.number === s.number),
      );
      const misses = prior.filter(
        (p) =>
          p &&
          p.load === s.load &&
          p.work < (p.target ?? minimum) &&
          (p.effort === "HARD" || p.observation?.rir === 0),
      ).length;
      if (!timed && misses >= 2 && loadsIndex > 0)
        return result(
          "reduce",
          "At least two matched sets fell short of their targets at high effort.",
          true,
          levels[loadsIndex - 1],
          Math.max(1, s.work),
        );
      const atTarget = (p: RecordedSet | undefined): p is RecordedSet =>
        !!p &&
        p.load === s.load &&
        p.work >= (p.target ?? minimum) &&
        p.work >= minimum;
      const confident = !timed && qualifying.every((e) => !e.baselineOnly &&
          (e.plannedSets ?? e.sets.length) === input.plannedSets && e.sets.length >= input.plannedSets) &&
        prior.slice(0, qualifying.length).every((p) => atTarget(p) &&
          (hasReserve(p, settings.minimumRir) || (p.effort === "MODERATE" && p.observation?.rir == null)));
      if (confident && s.work < maximum)
        return result(
          "reps",
          "Recent matched sets reached their targets with manageable effort at this resistance.",
          true,
          s.load,
          s.work + 1,
        );
      const next = levels[loadsIndex + 1];
      if (
        !input.holdWeight &&
        !timed && readyForWeight &&
        loadsIndex >= 0 &&
        next !== undefined &&
        (!kilograms ||
          (s.load! > 0 &&
            next <= s.load! * (1 + settings.maxKgStepPercent / 100) + 1e-8))
      )
        return result(
          "weight",
          `${settings.loadIncreaseExposures} consecutive complete exposures reached the upper targets with manageable effort. This is the next confirmed setting.`,
          true,
          next,
          config?.repPattern === "DESCENDING"
            ? Math.max(minimum, Math.min(maximum, minimum + progressionDefaults.descendingRepStep * (2 - s.number)))
            : minimum,
        );
      return result(
        "maintain",
        input.holdWeight
          ? "Weight increases are held. Keep your demonstrated resistance and build repetitions when ready."
          : weighted && !levels.length
            ? "Keep your demonstrated resistance. Confirm available resistance settings in Training before adding weight."
            : "Keep your demonstrated workload while building evidence for the next increase.",
      );
    });
  if (config && weighted && sets.some((set) => set.category === "weight")) {
    const ordered = pattern === "PYRAMID" ? [...sets].reverse() : sets;
    const fits = ordered.every((set, index) => {
      if (!index) return true;
      const previous = ordered[index - 1].load;
      return set.load !== null && previous !== null &&
        (pattern === "STRAIGHT" ? set.load === previous : set.load <= previous);
    });
    if (!fits) for (const set of sets) {
      if (set.category !== "weight") continue;
      const recorded = latest.sets.find((previous) => previous.number === set.number)!;
      Object.assign(set, {
        load: recorded.load, work: recorded.work, category: "maintain",
        decision: progressionLabels.maintain,
        reason: "The available increment would disrupt the selected resistance pattern.",
      });
    }
  }
  const shortRestDeclines = working.filter((e) =>
    e.sets.some((s, i) => {
      const previous = e.sets[i - 1];
      return (
        previous &&
        previous.restSeconds != null &&
        previous.restSeconds < 180 &&
        s.load === previous.load &&
        s.work < previous.work &&
        (s.effort === "HARD" || s.observation?.rir === 0)
      );
    }),
  ).length;
  const rest =
    enough &&
    !recoveryReason &&
    shortRestDeclines >= 2 &&
    input.restSeconds < 180
      ? Math.min(180, input.restSeconds + progressionDefaults.restIncreaseSeconds)
      : null;
  const category = recoveryReason
    ? "maintain"
    : !enough
      ? "insufficient"
      : rest
        ? "rest"
        : "maintain";
  const recentSets = working.flatMap((exposure) => exposure.sets.filter((set) =>
    !set.observation?.discomfort || set.observation.discomfort === "NONE"));
  return {
    sets,
    rest,
    category: category as ProgressionCategory,
    recoveryReason,
    methodologyVersion: trainingMethodologyVersion,
    ...(!timed && config?.repPattern === "DESCENDING" ? { descendingMinimum: minimum } : {}),
    reviewReason: input.reviewRestriction ? "Review the recorded limitations for this movement if their relevance is unclear." : null,
    baseline: latest ? {
      ...latest,
      sets: Array.from({ length: input.plannedSets }, (_, index) =>
        recentSets.find((set) => set.number === index + 1),
      ).filter((set): set is RecordedSet => set !== undefined),
    } : null,
    ...(baselineHold ? { baselineBlocked: true } : {}),
    exposures: working.length,
  };
}

/** Resolve a new set independently of its published programme prescription. */
export function workingSetBaseline(
  exposure: TrainingExposure | null | undefined,
  setNumber: number,
  input: {
    plannedLoad: number | null;
    target: number;
    allowedLoads?: number[];
    blocked?: boolean;
  },
) {
  const prior = exposure?.sets.find((set) => set.number === setNumber);
  const permitted = (load: number) => !input.allowedLoads?.length || input.allowedLoads.includes(load);
  const fallback = input.plannedLoad != null && permitted(input.plannedLoad) ? input.plannedLoad : null;
  if (!prior || prior.work <= 0 || input.blocked || exposure?.sets.some(
    (set) => set.observation?.deload || (set.observation?.discomfort && set.observation.discomfort !== "NONE"),
  )) return {
    load: fallback !== null && prior?.load != null && fallback > prior.load ? null : fallback,
    target: input.target,
  };

  if (prior.load !== null && !permitted(prior.load)) {
    const lower = input.allowedLoads?.filter((load) => load < prior.load!).sort((a, b) => b - a)[0];
    return { load: lower ?? (fallback !== null && fallback <= prior.load ? fallback : null), target: prior.work };
  }
  return { load: prior.load ?? fallback, target: prior.work };
}

export function adaptiveSetTarget(progression: Progression | undefined, setNumber: number, input: Parameters<typeof workingSetBaseline>[2]) {
  const previous = progression?.baseline?.sets.find((set) => set.number === setNumber);
  const target = previous || progression?.descendingMinimum === undefined ? input.target :
    Math.max(Math.min(input.target, progression.descendingMinimum), input.target - (setNumber - 1) * progressionDefaults.descendingRepStep);
  const baseline = workingSetBaseline(progression?.baseline, setNumber, {
    ...input, target, blocked: progression?.baselineBlocked,
  });
  const recommendation = progression?.sets.find((set) => set.number === setNumber);
  // New resistance and fatigue reductions require confirmation. Rep increases
  // at the established load can be used as the new workout's starting targets.
  return recommendation?.category === "reps" && recommendation.applicable &&
    recommendation.load === baseline.load
    ? { ...baseline, target: recommendation.work }
    : baseline;
}
