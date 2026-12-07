import type { OfflineWorkout } from "./offline-types";

/** Refresh display media without touching prescriptions, revision pins or pending training data. */
export function refreshWorkoutMedia(local: OfflineWorkout, server: OfflineWorkout): OfflineWorkout {
  if (local.id !== server.id || local.status === "COMPLETED") return local;
  const media = new Map([...server.catalogue ?? [], ...server.exercises].map(e => [e.exerciseId, e]));
  return { ...local, exercises: local.exercises.map(exercise => {
    const current = media.get(exercise.exerciseId);
    return current ? { ...exercise, imagePath: current.imagePath, videoPath: current.videoPath } : exercise;
  }), catalogue: local.catalogue?.map(exercise => {
    const current = media.get(exercise.exerciseId);
    return current ? { ...exercise, imagePath: current.imagePath, videoPath: current.videoPath } : exercise;
  }) };
}
