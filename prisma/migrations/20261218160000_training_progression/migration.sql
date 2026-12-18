ALTER TABLE "AppSettings" ADD COLUMN "trainingSettings" JSONB NOT NULL DEFAULT '{}';
ALTER TABLE "SetLog" ADD COLUMN "trainingObservation" JSONB;
CREATE TABLE "CoachingUsage" (
  "id" UUID PRIMARY KEY,
  "userId" UUID REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  "month" TEXT NOT NULL,
  "model" TEXT NOT NULL,
  "microUsd" INTEGER NOT NULL CHECK ("microUsd" >= 0),
  "inputTokens" INTEGER,
  "outputTokens" INTEGER,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "CoachingUsage_month_idx" ON "CoachingUsage" ("month");
CREATE INDEX "CoachingUsage_userId_month_idx" ON "CoachingUsage" ("userId", "month");
ALTER TABLE "WorkoutExercise" ADD COLUMN "trainingPrescription" JSONB;
