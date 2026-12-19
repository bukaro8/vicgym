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

export function recommendProgression(
  history: TrainingExposure[],
  config: ExerciseTrainingConfig | undefined,
  settings: TrainingSettings,
  input: {
    asOf: string;
    restSeconds: number;
    plannedSets: number;
    objective: TrainingSettings["objective"];
    loadType: string;
    loadMode?: string;
    measurement: string;
    restriction?: string;
    holdWeight?: boolean;
  },
) {
  const cutoff = Date.parse(input.asOf);
  const recent = history
    .map((exposure) => ({
      ...exposure,
      sets: exposure.sets.filter(
        (set) => set.work > 0 && set.observation?.kind !== "WARMUP",
      ),
    }))
    .filter(
      (exposure) => exposure.sets.length && Date.parse(exposure.date) <= cutoff,
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const working = recent
    .filter((exposure) => !exposure.sets.some((set) => set.observation?.deload))
    .slice(0, 3);
  const latest = working[0];
  const hours = latest ? (cutoff - Date.parse(latest.date)) / 3600000 : null;
  const recoveryAge = settings.recoveryAt
    ? cutoff - Date.parse(settings.recoveryAt)
    : Infinity;
  const discomfort = recent[0]?.sets.some(
    (set) =>
      set.observation?.discomfort && set.observation.discomfort !== "NONE",
  );
  const baselineHold =
    input.restriction ??
    (discomfort
      ? "Discomfort was recorded. Pause progression for this exercise."
      : recoveryAge >= 0 &&
          recoveryAge < 86400000 &&
          settings.recovery !== "READY"
        ? "Hold progression while your recovery check-in is active."
        : hours != null && hours >= settings.breakDays * 24
          ? "A training break makes the old workload less reliable."
          : null);
  const recoveryReason =
    baselineHold ??
    (hours != null && hours < settings.minimumRecoveryHours
      ? "The interval since the last workout for this exercise is short."
      : null);
  const objectiveRange = {
    STRENGTH: [4, 6],
    HYPERTROPHY: [8, 12],
    GENERAL: [8, 15],
  }[input.objective];
  const minimum = config?.minReps ?? objectiveRange[0];
  const maximum = config?.maxReps ?? objectiveRange[1];
  const machine = input.loadType === "MACHINE_LEVEL";
  const kilograms = input.loadType === "KILOGRAM";
  const weighted = kilograms || machine;
  const timed = input.measurement === "DURATION";
  const levels = [...new Set(config?.loads ?? [])]
    .filter((load) => !machine || Number.isInteger(load))
    .sort((a, b) => a - b);
  const pattern = config?.pattern ?? "STRAIGHT";
  const enough = working.length === 3;
  const matchedCount = latest?.plannedSets ?? input.plannedSets;
  const completeHistory =
    enough &&
    working.every((e) => e.sets.length >= (e.plannedSets ?? matchedCount));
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
      if (recoveryReason) return result("maintain", recoveryReason, false);
      if (!enough)
        return result(
          "insufficient",
          "Three comparable completed workouts are needed before suggesting changes.",
          false,
        );
      const loadsIndex = s.load == null ? -1 : levels.indexOf(s.load);
      if (weighted && loadsIndex < 0)
        return result(
          "maintain",
          "Confirm the available resistance values in Training before using a suggestion.",
          false,
        );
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
      const confident =
        !timed &&
        prior.every(
          (p) =>
            atTarget(p) &&
            (hasReserve(p, settings.minimumRir) ||
              (p.effort === "MODERATE" && p.observation?.rir == null)),
        );
      if (confident && s.work < maximum)
        return result(
          "reps",
          "The last three matched sets reached their targets with reserve at this resistance.",
          true,
          s.load,
          s.work + 1,
        );
      const next = levels[loadsIndex + 1];
      if (
        !input.holdWeight &&
        confident &&
        completeHistory &&
        prior.every(
          (p) => p!.work >= maximum && hasReserve(p!, settings.minimumRir),
        ) &&
        loadsIndex >= 0 &&
        next !== undefined &&
        (!kilograms ||
          (s.load! > 0 &&
            next <= s.load! * (1 + settings.maxKgStepPercent / 100) + 1e-8))
      )
        return result(
          "weight",
          "Three complete workouts reached the upper target on this set with reserve. This is the next confirmed setting.",
          true,
          next,
          minimum,
        );
      return result(
        "maintain",
        "The recorded workload remains a useful baseline. A further increase needs clearer evidence.",
      );
    });
  if (
    weighted &&
    sets.length &&
    sets.every((set) => set.applicable && set.load !== null)
  ) {
    const ordered = pattern === "PYRAMID" ? [...sets].reverse() : sets;
    let ceiling =
      pattern === "STRAIGHT"
        ? Math.min(...sets.map((set) => set.load!))
        : Infinity;
    for (const set of ordered) {
      if (set.load! > ceiling) {
        const recorded = latest.sets.find(
          (previous) => previous.number === set.number,
        )!;
        set.load = ceiling;
        set.work = Math.min(set.work, recorded.work);
        set.category = ceiling < recorded.load! ? "reduce" : "maintain";
        set.decision = progressionLabels[set.category];
        set.reason =
          "This confirmed setting keeps the selected set pattern within the supported loads.";
      }
      ceiling = set.load!;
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
      ? Math.min(180, input.restSeconds + 30)
      : null;
  const category = recoveryReason
    ? "maintain"
    : !enough
      ? "insufficient"
      : rest
        ? "rest"
        : "maintain";
  return {
    sets,
    rest,
    category: category as ProgressionCategory,
    recoveryReason,
    ...(baselineHold ? { baselineBlocked: true } : {}),
    exposures: working.length,
  };
}

/** Reuse proven resistance and set-by-set targets. The published plan remains the fallback. */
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
  const original = { load: input.plannedLoad, target: input.target };
  const previous = exposure?.sets.find((set) => set.number === setNumber);
  if (
    !previous ||
    previous.work <= 0 ||
    input.blocked ||
    exposure?.sets.some(
      (set) =>
        set.observation?.deload ||
        (set.observation?.discomfort && set.observation.discomfort !== "NONE"),
    ) ||
    (previous.load !== null &&
      input.allowedLoads?.length &&
      !input.allowedLoads.includes(previous.load))
  )
    return original;
  // A hard final set can share a baseline established by an earlier set at that resistance.
  if (
    previous.load !== null &&
    input.plannedLoad !== null &&
    previous.load > input.plannedLoad &&
    !exposure?.sets.some(
      (set) =>
        set.load === previous.load &&
        (set.effort === "EASY" ||
          set.effort === "MODERATE" ||
          hasReserve(set, 2)),
    )
  )
    return original;
  return {
    load: previous.load ?? input.plannedLoad,
    target: Math.min(input.target, previous.work),
  };
}
