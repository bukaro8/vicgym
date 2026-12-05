export type PrescriptionGuidanceData = {
  targetRpe?: number | null;
  progressionTarget?: string | null;
  coachingNotes?: string | null;
};
export function PrescriptionGuidance({
  exercise,
}: {
  exercise: PrescriptionGuidanceData;
}) {
  if (
    exercise.targetRpe == null &&
    !exercise.progressionTarget &&
    !exercise.coachingNotes
  )
    return null;
  return (
    <aside
      aria-label="Trainer guidance"
      className="my-3 space-y-2 rounded-xl bg-accent/60 p-3 text-sm"
    >
      {exercise.targetRpe != null && (
        <p className="font-semibold">Target RPE {exercise.targetRpe} / 10</p>
      )}
      {exercise.progressionTarget && (
        <p className="whitespace-pre-wrap">
          <strong>Progression:</strong> {exercise.progressionTarget}
        </p>
      )}
      {exercise.coachingNotes && (
        <p className="whitespace-pre-wrap">
          <strong>Coach:</strong> {exercise.coachingNotes}
        </p>
      )}
    </aside>
  );
}
