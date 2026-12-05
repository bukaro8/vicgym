BEGIN;
-- AlterTable
ALTER TABLE "ProgramVersion" ADD COLUMN     "nameSnapshot" TEXT,
ADD COLUMN     "weeklySchedule" JSONB;

-- AlterTable
ALTER TABLE "WorkoutExercise" ADD COLUMN "preferPlannedLoad" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "WorkoutExercise" ADD COLUMN     "coachingNotes" TEXT,
ADD COLUMN     "progressionTarget" TEXT,
ADD COLUMN     "targetRpe" DOUBLE PRECISION;

-- AlterTable
ALTER TABLE "ExerciseSession" ADD COLUMN     "coachingNotes" TEXT,
ADD COLUMN     "progressionTarget" TEXT,
ADD COLUMN     "targetRpe" DOUBLE PRECISION;

-- CreateTable
CREATE TABLE "ProgrammeDraft" (
    "id" UUID NOT NULL,
    "authorId" UUID NOT NULL,
    "traineeId" UUID,
    "programId" UUID,
    "baseVersionId" UUID,
    "sourceVersionId" UUID,
    "publishedVersionId" UUID,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "document" JSONB NOT NULL,
    "preview" JSONB,
    "previewToken" UUID,
    "activate" BOOLEAN NOT NULL DEFAULT false,
    "archivedAt" TIMESTAMP(3),
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "ProgrammeDraft_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "ProgrammeDraft_publishedVersionId_key" ON "ProgrammeDraft"("publishedVersionId");

-- CreateIndex
CREATE INDEX "ProgrammeDraft_authorId_updatedAt_idx" ON "ProgrammeDraft"("authorId", "updatedAt");

-- CreateIndex
CREATE INDEX "ProgrammeDraft_traineeId_idx" ON "ProgrammeDraft"("traineeId");

-- CreateIndex
CREATE INDEX "ProgrammeDraft_programId_idx" ON "ProgrammeDraft"("programId");

-- AddForeignKey
ALTER TABLE "ProgrammeDraft" ADD CONSTRAINT "ProgrammeDraft_authorId_fkey" FOREIGN KEY ("authorId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeDraft" ADD CONSTRAINT "ProgrammeDraft_traineeId_fkey" FOREIGN KEY ("traineeId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeDraft" ADD CONSTRAINT "ProgrammeDraft_programId_fkey" FOREIGN KEY ("programId") REFERENCES "WorkoutProgram"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeDraft" ADD CONSTRAINT "ProgrammeDraft_baseVersionId_fkey" FOREIGN KEY ("baseVersionId") REFERENCES "ProgramVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeDraft" ADD CONSTRAINT "ProgrammeDraft_sourceVersionId_fkey" FOREIGN KEY ("sourceVersionId") REFERENCES "ProgramVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProgrammeDraft" ADD CONSTRAINT "ProgrammeDraft_publishedVersionId_fkey" FOREIGN KEY ("publishedVersionId") REFERENCES "ProgramVersion"("id") ON DELETE SET NULL ON UPDATE CASCADE;


ALTER TABLE "WorkoutExercise" ADD CONSTRAINT "WorkoutExercise_targetRpe_range" CHECK ("targetRpe" IS NULL OR ("targetRpe" BETWEEN 1 AND 10 AND "targetRpe" * 2 = floor("targetRpe" * 2)));
ALTER TABLE "ExerciseSession" ADD CONSTRAINT "ExerciseSession_targetRpe_range" CHECK ("targetRpe" IS NULL OR ("targetRpe" BETWEEN 1 AND 10 AND "targetRpe" * 2 = floor("targetRpe" * 2)));
COMMIT;
