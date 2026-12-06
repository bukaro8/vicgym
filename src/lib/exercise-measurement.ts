import { z } from "zod";

export class MeasurementValidationError extends Error {}

export type MeasurementType = "REPETITIONS" | "DURATION";
export const durationSecondsSchema = z.number().int().min(1).max(86400);
export const actualDurationSchema = z.number().int().min(0).max(86400).nullable().optional();
export function measurementLabel(value: { repMode?:string; measurementType?: string; targetReps?: number; targetDurationSeconds?: number | null }) {
  return value.measurementType === "DURATION" ? `${value.targetDurationSeconds ?? 0}s` : `${value.targetReps ?? 12} reps${value.repMode==="PER_SIDE"?" per side":""}`;
}
/** The pinned server session determines units. Legacy payloads mean repetitions. */
export function validateSetMeasurement(
  session: { measurementType?: string }, input: { actualReps?: number | null; actualDurationSeconds?: number | null }, completed = false,
) {
  if (session.measurementType === "DURATION") {
    if (input.actualReps != null) throw new MeasurementValidationError("Duration sets cannot contain repetitions");
    const seconds = actualDurationSchema.parse(input.actualDurationSeconds) ?? null;
    if (completed && seconds === null) throw new MeasurementValidationError("Completed duration sets require seconds");
    return { actualReps: null, actualDurationSeconds: seconds };
  }
  if (input.actualDurationSeconds != null) throw new MeasurementValidationError("Repetition sets cannot contain duration");
  const reps = z.number().int().min(0).max(999).nullable().parse(input.actualReps ?? null);
  if (completed && reps === null) throw new MeasurementValidationError("Completed sets require repetitions");
  return { actualReps: reps, actualDurationSeconds: null };
}
