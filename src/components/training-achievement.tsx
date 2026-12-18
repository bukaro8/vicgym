"use client";

import { Award } from "lucide-react";
import { useEffect, useState } from "react";
import { claimTrainingAchievement, getOfflineWorkout } from "@/lib/offline-db";

export function TrainingAchievement({ label }: { label: string }) {
  return (
    <p
      role="status"
      className="training-achievement inline-flex items-center gap-2 rounded-full bg-accent px-3 py-2 text-sm font-semibold text-primary"
    >
      <Award className="size-4" aria-hidden="true" />
      {label}
    </p>
  );
}

export function WorkoutAchievement({ sessionId }: { sessionId: string }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    void getOfflineWorkout(sessionId)
      .then(async (workout) => {
        if (
          workout?.status === "COMPLETED" &&
          (workout.cardioDurationSeconds ||
            workout.exercises.some((e) =>
              e.sets.some((set) => set.completedAt),
            )) &&
          (await claimTrainingAchievement(`workout:${sessionId}`))
        )
          setShown(true);
      })
      .catch(() => undefined);
  }, [sessionId]);
  return shown ? (
    <div className="mt-3">
      <TrainingAchievement label="Workout complete" />
    </div>
  ) : null;
}
