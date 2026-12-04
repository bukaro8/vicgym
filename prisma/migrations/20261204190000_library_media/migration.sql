BEGIN;
ALTER TABLE "ExerciseMedia" ADD COLUMN "disabled" BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE "CatalogueAsset" (
 "id" UUID NOT NULL PRIMARY KEY,
 "ownerId" UUID NOT NULL,
 "kind" "MediaKind" NOT NULL,
 "storagePath" TEXT NOT NULL UNIQUE,
 "sourceFilename" TEXT NOT NULL,
 "byteSize" INTEGER NOT NULL,
 "width" INTEGER NOT NULL,
 "height" INTEGER NOT NULL,
 "durationSeconds" DOUBLE PRECISION,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "CatalogueAsset" ADD COLUMN "cloudinaryPublicId" TEXT UNIQUE,
 ADD COLUMN "cloudinaryAssetId" TEXT UNIQUE,
 ADD COLUMN "cloudinaryVersion" INTEGER,
 ADD COLUMN "checksum" TEXT;
CREATE TABLE "CatalogueUpload" (
 "id" UUID NOT NULL PRIMARY KEY, "ownerId" UUID NOT NULL, "kind" "MediaKind" NOT NULL,
 "checksum" TEXT NOT NULL, "publicId" TEXT NOT NULL UNIQUE, "sourceFilename" TEXT NOT NULL,
 "assetId" UUID, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE ("ownerId", "kind", "checksum")
);
CREATE OR REPLACE FUNCTION publish_exercise_revision(identity_id UUID, source TEXT DEFAULT 'VERIFIED')
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE identity_row "Exercise"; revision_id UUID;
BEGIN
 SELECT * INTO STRICT identity_row FROM "Exercise" WHERE id = identity_id FOR UPDATE;
 INSERT INTO "ExerciseRevision" ("exerciseId", "version", provenance, snapshot)
 SELECT identity_id, COALESCE(MAX(version), 0) + 1, source,
 jsonb_build_object(
 'active', identity_row.active,
 'techniqueUrl', identity_row."techniqueUrl",
 'media', COALESCE((SELECT jsonb_agg(jsonb_build_object('id', id, 'kind', kind, 'storagePath', "storagePath", 'altText', "altText", 'provider', provider) ORDER BY id)
 FROM "ExerciseMedia" WHERE "exerciseId" = identity_id AND NOT disabled), '[]'::jsonb),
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
