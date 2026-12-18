"use client";

import { preparedImageUrls } from "@/lib/cloudinary-delivery";
import { useEffect } from "react";

import { prepareOfflineWorkout } from "@/lib/offline-db";
import type { OfflineWorkout } from "@/lib/offline-types";

export function OfflineWorkoutBootstrap({ snapshot, onReady, onError }: Readonly<{ snapshot: OfflineWorkout; onReady?: (workout: OfflineWorkout) => void; onError?: (message: string) => void }>) {
  useEffect(() => {
    void (async () => {
      const ready = await prepareOfflineWorkout(snapshot);
      onReady?.(ready);
      const mediaUrls = ready.exercises.flatMap((exercise) => exercise.imagePath ? preparedImageUrls(exercise.imagePath) : []);
      const urls = ["/offline", ...snapshot.exercises.map((exercise) => `/offline/workout/${snapshot.id}/${exercise.id}`), `/offline/finish/${snapshot.id}`, `/offline/summary/${snapshot.id}`, ...mediaUrls];
      const registration = "serviceWorker" in navigator ? await navigator.serviceWorker.ready : undefined;
      const worker = navigator.serviceWorker?.controller ?? registration?.active;
      worker?.postMessage({ type: "VICGYM_PREPARE_WORKOUT", urls });
    })().catch(() => onError?.("Local workout storage is unavailable. Reopen VicGym before logging sets."));
  }, [snapshot, onReady, onError]);
  return null;
}
