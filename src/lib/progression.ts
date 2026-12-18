import type {
  ExerciseTrainingConfig,
  TrainingSettings,
} from "./training-config";
import type { TrainingExposure } from "./training-performance";

export type Progression = ReturnType<typeof recommendProgression>;

export function recommendProgression(
  history: TrainingExposure[],
  config: ExerciseTrainingConfig | undefined,
  settings: TrainingSettings,
  input: {
    asOf: string;
    position?: number;
    restSeconds: number;
    plannedSets: number;
    precedingSets?: number;
    objective: TrainingSettings["objective"];
    loadType: string;
    loadMode?: string;
    measurement: string;
  },
) {
  const ordered = history
    .filter(
      (e) =>
        e.position === input.position &&
        (e.precedingSets === undefined ||
          input.precedingSets === undefined ||
          e.precedingSets === input.precedingSets) &&
        !e.sets.some((s) => s.observation?.deload),
    )
    .sort((a, b) => b.date.localeCompare(a.date));
  const working = ordered
    .map((e) => ({
      ...e,
      sets: e.sets.filter((s) => s.observation?.kind !== "WARMUP"),
    }))
    .filter((e) => e.sets.length);
  const latest = working[0];
  const cutoff = Date.parse(input.asOf);
  const hours = latest ? (cutoff - Date.parse(latest.date)) / 3600000 : null;
  const freshRecovery =
    settings.recoveryAt != null &&
    cutoff - Date.parse(settings.recoveryAt) < 86400000;
  const discomfort = history
    .slice()
    .sort((a, b) => b.date.localeCompare(a.date))[0]
    ?.sets.some(
      (s) => s.observation?.discomfort && s.observation.discomfort !== "NONE",
    );
  const objectiveRange = {
    STRENGTH: [4, 6],
    HYPERTROPHY: [8, 12],
    GENERAL: [8, 15],
  }[input.objective];
  const minimum = config?.minReps ?? objectiveRange[0];
  const maximum = config?.maxReps ?? objectiveRange[1];
  const levels = [...new Set(config?.loads ?? [])].sort((a, b) => a - b);
  const kilograms = input.loadType === "KILOGRAM";
  const weighted = kilograms || input.loadType === "MACHINE_LEVEL";
  const timed = input.measurement === "DURATION";
  const estimate =
    kilograms && input.loadMode !== "ADDITIONAL_WEIGHT" && !timed && !discomfort
      ? (latest?.sets
          .filter(
            (s) =>
              s.load !== null &&
              s.load > 0 &&
              s.work <= 10 &&
              s.observation?.rir === 0 &&
              s.observation.discomfort === "NONE",
          )
          .reduce<number | null>(
            (best, s) =>
              Math.max(
                best ?? 0,
                s.work === 1 ? s.load! : s.load! * (1 + s.work / 30),
              ),
            null,
          ) ?? null)
      : null;

  // An ambiguous or missing report never earns an increase.
  const recoveryReason = discomfort
    ? "Discomfort was recorded. Pause progression for this exercise."
    : freshRecovery && settings.recovery !== "READY"
      ? "Your recent recovery check-in calls for holding progression."
      : hours != null && hours < settings.minimumRecoveryHours
        ? "The interval since the last comparable workout is short."
        : hours != null && hours >= settings.breakDays * 24
          ? "A training break makes the old workload a less reliable baseline."
          : null;
  const plateau =
    working.length >= settings.exposures + 1 &&
    working
      .slice(0, settings.exposures + 1)
      .every(
        (e) =>
          e.sets.length === latest.sets.length &&
          e.sets.every(
            (s, i) =>
              s.load === latest.sets[i].load && s.work === latest.sets[i].work,
          ),
      );
  const pattern = config?.pattern ?? "STRAIGHT";
  const sets = (latest?.sets ?? [])
    .filter((s) => s.number <= input.plannedSets)
    .map((s) => {
      const prior = working
        .slice(0, settings.exposures)
        .map((e) => e.sets.find((item) => item.number === s.number));
      const confident =
        prior.length === settings.exposures &&
        prior.every(
          (p) =>
            p &&
            p.load === s.load &&
            p.observation?.kind === "WORKING" &&
            p.observation.discomfort === "NONE" &&
            p.observation.rir != null &&
            p.observation.rir >= settings.minimumRir,
        );
      const loadIndex = s.load === null ? -1 : levels.indexOf(s.load);
      const result = {
        number: s.number,
        load: s.load,
        work: s.work,
        decision: "Maintain",
        reason:
          "Repeat the recorded target while building comparable evidence.",
        applicable: true,
      };
      if (discomfort)
        return {
          ...result,
          decision: "Paused",
          reason: recoveryReason!,
          applicable: false,
        };
      if (weighted && loadIndex < 0)
        return {
          ...result,
          decision: "Confirm equipment",
          reason:
            "This resistance is outside your confirmed settings or no settings are configured.",
          applicable: false,
        };
      if (
        !timed &&
        s.work < minimum &&
        loadIndex > 0 &&
        s.observation?.rir === 0 &&
        !recoveryReason
      )
        return {
          ...result,
          load: levels[loadIndex - 1],
          work: minimum,
          decision: "Reduce",
          reason:
            "The last working set fell below your range at zero repetitions in reserve.",
        };
      if (recoveryReason)
        return { ...result, reason: recoveryReason, applicable: false };
      if (!timed && config && confident && s.work < maximum)
        return {
          ...result,
          work: s.work + 1,
          decision: "Add a repetition",
          reason:
            "Recent matched working sets met your effort threshold at this resistance.",
        };
      if (
        !timed &&
        config &&
        confident &&
        prior.every((p) => p!.work >= maximum) &&
        loadIndex >= 0 &&
        loadIndex + 1 < levels.length &&
        (!kilograms ||
          (s.load !== null &&
            s.load > 0 &&
            levels[loadIndex + 1] <=
              s.load * (1 + settings.maxKgStepPercent / 100) + 1e-8))
      )
        return {
          ...result,
          load: levels[loadIndex + 1],
          work: minimum,
          decision: "Increase",
          reason:
            "Every matched working set reached your upper target with reserve. This is the next confirmed resistance.",
        };
      return result;
    });
  // Shape the working sets without adding new ones. Only use confirmed
  // levels at or below a set's independently justified resistance.
  const shaped = sets.map((set) => ({ ...set }));
  if (
    weighted &&
    shaped.length &&
    shaped.every((set) => set.applicable && set.load !== null)
  ) {
    const ordered = pattern === "PYRAMID" ? [...shaped].reverse() : shaped;
    let ceiling =
      pattern === "STRAIGHT"
        ? Math.min(...ordered.map((s) => s.load!))
        : Infinity;
    for (const set of ordered) {
      if (set.load! > ceiling) {
        set.load = ceiling;
        set.work = Math.min(set.work, minimum);
        set.decision = "Adjust set pattern";
        set.reason =
          "This confirmed resistance preserves your selected pattern without exceeding the independently justified load.";
      }
      ceiling = set.load!;
    }
  } else if (weighted && shaped.some((set) => !set.applicable)) {
    // Partial guidance may apply to a set, but cannot claim a complete shape.
    for (const set of shaped)
      if (set.applicable)
        set.reason += " The remaining sets have limited comparable evidence.";
  }
  const rest =
    !recoveryReason &&
    latest &&
    latest.sets.some(
      (s, i) =>
        i > 0 &&
        s.load === latest.sets[i - 1].load &&
        s.work < latest.sets[i - 1].work &&
        s.observation?.rir === 0,
    ) &&
    input.restSeconds < 180
      ? Math.min(180, input.restSeconds + 30)
      : null;
  return {
    pattern,
    minimum,
    maximum,
    estimate: estimate === null ? null : Math.round(estimate * 10) / 10,
    plateau,
    hours,
    recoveryReason,
    rest,
    sets: shaped,
  };
}
