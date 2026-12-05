BEGIN;
-- AlterTable
ALTER TABLE "Exercise" ADD COLUMN     "aliases" TEXT[] DEFAULT ARRAY[]::TEXT[],
ADD COLUMN     "deletedAt" TIMESTAMP(3),
ADD COLUMN     "mergedIntoId" UUID,
ADD COLUMN     "movementPattern" TEXT,
ADD COLUMN     "variationTags" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- CreateTable
CREATE TABLE "CatalogueOperation" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "input" JSONB NOT NULL,
    "preview" JSONB NOT NULL,
    "result" JSONB,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "appliedAt" TIMESTAMP(3),

    CONSTRAINT "CatalogueOperation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ExerciseDuplicateDismissal" (
    "pairKey" TEXT NOT NULL,
    "fingerprint" TEXT NOT NULL,
    "ownerId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ExerciseDuplicateDismissal_pkey" PRIMARY KEY ("pairKey")
);

-- CreateIndex
CREATE INDEX "Exercise_mergedIntoId_idx" ON "Exercise"("mergedIntoId");

-- AddForeignKey
ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_mergedIntoId_fkey" FOREIGN KEY ("mergedIntoId") REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_retired_inactive" CHECK (("deletedAt" IS NULL AND "mergedIntoId" IS NULL) OR NOT active);
ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_merge_not_self" CHECK ("mergedIntoId" IS DISTINCT FROM id);

CREATE OR REPLACE FUNCTION publish_exercise_revision(identity_id UUID, source TEXT DEFAULT 'VERIFIED')
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE identity_row "Exercise"; revision_id UUID;
BEGIN
 SELECT * INTO STRICT identity_row FROM "Exercise" WHERE id = identity_id FOR UPDATE;
 INSERT INTO "ExerciseRevision" ("exerciseId", "version", provenance, snapshot)
 SELECT identity_id, COALESCE(MAX(version), 0) + 1, source,
 jsonb_build_object(
 'measurementType', identity_row."measurementType", 'defaultDurationSeconds', identity_row."defaultDurationSeconds",
 'aliases', identity_row.aliases, 'movementPattern', identity_row."movementPattern", 'variationTags', identity_row."variationTags",
 'name', identity_row.name, 'instructions', identity_row.instructions,
 'techniqueGuidance', identity_row."techniqueGuidance",
 'defaultTargetReps', identity_row."defaultTargetReps", 'defaultRestSeconds', identity_row."defaultRestSeconds",
 'repMode', identity_row."repMode", 'loadTrackingType', identity_row."loadTrackingType",
 'loadEntryMode', identity_row."loadEntryMode", 'loadMultiplier', identity_row."loadMultiplier",
 'muscles', COALESCE((SELECT jsonb_agg(jsonb_build_object('role', em.role, 'muscle', jsonb_build_object('id', m.id, 'slug', m.slug, 'name', m.name)) ORDER BY m.slug)
 FROM "ExerciseMuscle" em JOIN "Muscle" m ON m.id = em."muscleId" WHERE em."exerciseId" = identity_id), '[]'::jsonb),
 'equipment', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', eq.id, 'name', eq.name) ORDER BY eq.slug)
 FROM "ExerciseRequiredEquipment" req JOIN "Equipment" eq ON eq.id = req."equipmentId" WHERE req."exerciseId" = identity_id), '[]'::jsonb))
 FROM "ExerciseRevision" WHERE "exerciseId" = identity_id RETURNING id INTO revision_id;
 UPDATE "Exercise" SET "currentRevisionId" = revision_id WHERE id = identity_id;
 RETURN revision_id;
END $$;
COMMIT;
