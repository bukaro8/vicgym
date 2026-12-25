import type { Progression, ProgressionEvidence } from "./progression";
import type { SetObservation } from "./training-config";
import type { TrainingInsights } from "./training-performance";

export type OfflineSet = {
  observation?: SetObservation;
  measurementType?: "REPETITIONS" | "DURATION"; targetDurationSeconds?: number | null; actualDurationSeconds?: number | null;
  effort?: import("@/lib/set-effort").SetEffortValue | null;
  id: string;
  setNumber: number;
  targetReps: number;
  actualReps: number | null;
  weightKg: number | null;
  loadValue?: number | null;
  loadTrackingType?: "KILOGRAM" | "MACHINE_LEVEL" | "BODYWEIGHT" | "REPS_ONLY" | null;
  loadEntryMode?: "ADDITIONAL_WEIGHT" | "STACK_TOTAL" | "TOTAL_LOAD" | "PER_DUMBBELL" | "BODYWEIGHT" | "NONE" | null;
  completedAt: string | null;
  notes?: string | null;
};

export type OfflineExercise = {
  guidance?: {hold:boolean;notes:string};
  precedingSets?: number;
  repMode?: "TOTAL" | "PER_SIDE";
  targetRpe?: number | null; progressionTarget?: string | null; coachingNotes?: string | null;
  measurementType?: "REPETITIONS" | "DURATION"; targetDurationSeconds?: number | null;
  exerciseRevisionId?: string | null;
  id: string;
  exerciseId: string;
  slug: string;
  name: string;
  position: number;
  plannedSets: number;
  targetReps: number;
  restSeconds: number;
  autoRest: boolean;
  isAdHoc?: boolean;
  loadTrackingType?: "KILOGRAM" | "MACHINE_LEVEL" | "BODYWEIGHT" | "REPS_ONLY" | null;
  loadEntryMode?: "ADDITIONAL_WEIGHT" | "STACK_TOTAL" | "TOTAL_LOAD" | "PER_DUMBBELL" | "BODYWEIGHT" | "NONE" | null;
  equipmentName: string | null;
  imagePath: string | null;
  videoPath?: string | null;
  sets: OfflineSet[];
  previousPerformance?: string[];
  insights?: TrainingInsights;
  progression?: Progression;
  progressionEvidence?: ProgressionEvidence;
  deload?: boolean;
};

export type OfflineCatalogueExercise = {
  guidance?: OfflineExercise["guidance"];
  aliases?: string[];
  muscles?: {name:string;role:string}[];
  equipment?: string[];
  previousPerformance?: string[];
  insights?: TrainingInsights;
  progression?: Progression;
  progressionEvidence?: ProgressionEvidence;
  deload?: boolean;
  repMode?: "TOTAL" | "PER_SIDE";
  measurementType?: "REPETITIONS" | "DURATION"; defaultDurationSeconds?: number | null;
  exerciseRevisionId?: string | null;
  defaultRestSeconds?: number;
  exerciseId: string;
  slug: string;
  name: string;
  defaultTargetReps: number;
  loadTrackingType: "KILOGRAM" | "MACHINE_LEVEL" | "BODYWEIGHT" | "REPS_ONLY";
  loadEntryMode: "ADDITIONAL_WEIGHT" | "STACK_TOTAL" | "TOTAL_LOAD" | "PER_DUMBBELL" | "BODYWEIGHT" | "NONE";
  equipmentName: string | null;
  imagePath: string | null;
  videoPath?: string | null;
};

export type OfflineWorkout = {
  schemaVersion: 1 | 2;
  id: string;
  programId: string;
  programSlug: string;
  programName: string;
  programVersionId: string;
  programVersionNumber: number;
  workoutDayId: string;
  workoutDaySlug: string;
  status: "IN_PROGRESS" | "COMPLETED";
  workoutDayName: string;
  startedAt: string;
  completedAt: string | null;
  cardioPlanned?: boolean;
  cardioStartedAt?: string | null;
  cardioStoppedAt?: string | null;
  cardioDurationSeconds?: number;
  currentExerciseId: string | null;
  exercises: OfflineExercise[];
  catalogue?: OfflineCatalogueExercise[];
  updatedAt: string;
  completionReceiptId?: string;
};

export type OfflineTimer = {
  id: string;
  /** Optional only for timers persisted by VicGym versions before timer ownership was recorded. */
  sessionId?: string;
  setLogId: string;
  status: "RUNNING" | "PAUSED";
  configuredSeconds: number;
  startedAt: string;
  endsAt: string | null;
  pausedAt: string | null;
  pausedRemainingMs: number | null;
  exerciseName: string;
  completedSetNumber: number;
  nextSetId: string | null;
  updatedAt: string;
};

export type OfflineMutationType = "ADD_EXERCISE" | "ADD_SET" | "UPSERT_SET" | "UPSERT_TIMER" | "UPDATE_CARDIO" | "FINISH_WORKOUT" | "COMPLETE_WORKOUT";
export type OfflineMutation = {
  id: string;
  sequence: number;
  type: OfflineMutationType;
  sessionId: string;
  targetId: string;
  payload: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  lastError: string | null;
};

export type SyncState = "synced" | "saved-local" | "syncing" | "needs-attention" | "offline";
