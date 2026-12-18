import type { OfflineExercise, OfflineSet } from "./offline-types";

export function setAchievement(
  set: OfflineSet,
  exercise: Pick<OfflineExercise, "loadTrackingType" | "insights">,
) {
  const history = exercise.insights;
  const work =
    set.measurementType === "DURATION"
      ? set.actualDurationSeconds
      : set.actualReps;
  if (
    !set.completedAt ||
    !work ||
    !history?.last ||
    set.observation?.kind === "WARMUP" ||
    set.observation?.deload ||
    (set.observation?.discomfort && set.observation.discomfort !== "NONE")
  )
    return null;
  const weighted =
    exercise.loadTrackingType === "KILOGRAM" ||
    exercise.loadTrackingType === "MACHINE_LEVEL";
  const load = weighted ? (set.loadValue ?? null) : null;
  if (weighted && load === null) return null;
  if (
    load !== null &&
    history.record?.load != null &&
    load > history.record.load
  )
    return { type: "load", label: "Personal record · resistance" };
  const previous = history.bestByLoad?.[String(load)];
  if (previous !== undefined && work > previous)
    return {
      type: "work",
      label:
        set.measurementType === "DURATION"
          ? "Personal record · duration"
          : "Personal record · repetitions",
    };
  const previousAtLoad = history.last.sets
    .filter((s) => s.load === load)
    .reduce((best, s) => Math.max(best, s.work), 0);
  if (previousAtLoad && work > previousAtLoad)
    return {
      type: "improvement",
      label:
        set.measurementType === "DURATION"
          ? "Duration improved"
          : "Repetitions improved",
    };
  if (
    load !== null &&
    history.latest?.load != null &&
    load > history.latest.load
  )
    return { type: "increase", label: "Working resistance increased" };
  if (history.sessionCount === 2 && history.first)
    return {
      type: `consistent-${history.first.date}`,
      label: "Three workouts logged for this exercise",
    };
  return null;
}
