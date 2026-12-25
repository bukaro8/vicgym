import { z } from "zod";
import { progressionDefaults } from "./training-methodology";

export const setObservation = z
  .object({
    deload: z.boolean().optional(),
    kind: z.enum(["WORKING", "WARMUP"]),
    rir: z.number().int().min(0).max(10).nullable(),
    discomfort: z.enum(["NONE", "MUSCULAR", "JOINT", "OTHER"]).nullable(),
  })
  .strict();
export type SetObservation = z.infer<typeof setObservation>;
export function readObservation(value: unknown): SetObservation | null {
  return setObservation.safeParse(value).data ?? null;
}

const resistance = z.number().nonnegative().max(9999).multipleOf(0.01);
export const exerciseTrainingConfig = z
  .object({
    exerciseId: z.uuid(),
    revisionId: z.uuid(),
    minReps: z.number().int().min(1).max(100),
    maxReps: z.number().int().min(1).max(100),
    pattern: z.enum(["STRAIGHT", "PYRAMID", "REVERSE_PYRAMID"]),
    repPattern: z.enum(["HISTORICAL", "DESCENDING"]).optional(),
    loads: z.array(resistance).max(200),
  })
  .refine(
    (c) => c.maxReps >= c.minReps,
    "Maximum repetitions must be at least the minimum.",
  );
export type ExerciseTrainingConfig = z.infer<typeof exerciseTrainingConfig>;

export const exerciseGuidance = z.object({ exerciseId:z.uuid(), hold:z.boolean(), notes:z.string().trim().max(500) });

export const trainingSettings = z.object({
  objective: z.enum(["STRENGTH", "HYPERTROPHY", "GENERAL", "ENDURANCE"]).default("GENERAL"),
  loadIncreaseExposures: z.number().int().min(2).max(progressionDefaults.exposureWindow).default(progressionDefaults.loadIncreaseExposures),
  exposures: z.number().int().min(2).max(6).default(2),
  minimumRir: z.number().int().min(1).max(4).default(2),
  maxKgStepPercent: z.number().int().min(1).max(25).default(15),
  breakDays: z.number().int().min(7).max(90).default(21),
  minimumRecoveryHours: z.number().int().min(0).max(96).default(24),
  recovery: z.enum(["READY", "TIRED", "DELOAD"]).nullable().default(null),
  recoveryAt: z.iso.datetime().nullable().default(null),
  aiConsent: z.boolean().default(false),
  guidance: z.array(exerciseGuidance).max(500).default([]),
  exercises: z.array(exerciseTrainingConfig).max(500).default([]),
});
export type TrainingSettings = z.infer<typeof trainingSettings>;
export function readTrainingSettings(value: unknown) {
  return trainingSettings.parse(value ?? {});
}

export const trainingPrescription = z.object({
  pattern: z.enum(["STRAIGHT", "PYRAMID", "REVERSE_PYRAMID"]),
  sets: z
    .array(
      z.object({
        number: z.number().int().positive(),
        load: resistance.nullable(),
        work: z.number().int().min(1).max(86400),
      }),
    )
    .min(1)
    .max(20),
});
