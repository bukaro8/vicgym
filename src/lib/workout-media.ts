import type { OfflineWorkout } from "./offline-types";

/** Refresh display media without touching prescriptions, revision pins or pending training data. */
export function refreshWorkoutMedia(local: OfflineWorkout, server: OfflineWorkout): OfflineWorkout {
  if (local.id !== server.id || local.status === "COMPLETED") return local;
  const media = new Map([...server.catalogue ?? [], ...server.exercises].map(e => [e.exerciseId, e]));
  function previousPerformance(exercise: NonNullable<OfflineWorkout["catalogue"]>[number] | OfflineWorkout["exercises"][number]) {
    const current = media.get(exercise.exerciseId);
    return current?.previousPerformance && current.measurementType === exercise.measurementType &&
      current.loadTrackingType === exercise.loadTrackingType && current.loadEntryMode === exercise.loadEntryMode
      ? current.previousPerformance : exercise.previousPerformance;
  }
  return { ...local, exercises: local.exercises.map(exercise => {
    const current = media.get(exercise.exerciseId);
    const fresh = current?.insights && current.exerciseRevisionId === exercise.exerciseRevisionId &&
      current.measurementType === exercise.measurementType && current.loadTrackingType === exercise.loadTrackingType &&
      current.loadEntryMode === exercise.loadEntryMode && current.insights.asOf >= (exercise.insights?.asOf ?? "");
    return current ? { ...exercise, ...(fresh ? { insights: current.insights, progression: current.progression, deload: current.deload } : {}), previousPerformance: previousPerformance(exercise), imagePath: current.imagePath, videoPath: current.videoPath } : exercise;
  }), catalogue: local.catalogue?.map(exercise => {
    const current = media.get(exercise.exerciseId);
    const fresh = current?.insights && current.exerciseRevisionId === exercise.exerciseRevisionId &&
      current.measurementType === exercise.measurementType && current.loadTrackingType === exercise.loadTrackingType &&
      current.loadEntryMode === exercise.loadEntryMode && current.insights.asOf >= (exercise.insights?.asOf ?? "");
    return current ? { ...exercise, ...(fresh ? { insights: current.insights, progression: current.progression, deload: current.deload } : {}), previousPerformance: previousPerformance(exercise), imagePath: current.imagePath, videoPath: current.videoPath } : exercise;
  }) };
}
