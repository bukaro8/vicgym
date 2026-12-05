BEGIN;
-- AlterTable
ALTER TABLE "OnboardingProfile" ADD COLUMN     "adminCoachingNotes" TEXT,
ADD COLUMN     "availableEquipmentIds" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "coachingReviewedAt" TIMESTAMP(3),
ADD COLUMN     "coachingUpdatedById" UUID,
ADD COLUMN     "equipmentRestricted" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "excludedExerciseIds" UUID[] DEFAULT ARRAY[]::UUID[],
ADD COLUMN     "exerciseRestrictions" TEXT,
ADD COLUMN     "limitationsConfirmed" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "preferredTrainingDays" INTEGER[] DEFAULT ARRAY[]::INTEGER[],
ADD COLUMN     "trainingObjectives" TEXT;

COMMIT;
