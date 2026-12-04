BEGIN;
ALTER TABLE "Exercise" ADD COLUMN "measurementType" "MeasurementType" NOT NULL DEFAULT 'REPETITIONS', ADD COLUMN "defaultDurationSeconds" INTEGER;
ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_duration_target" CHECK (("measurementType" = 'REPETITIONS' AND "defaultDurationSeconds" IS NULL) OR ("measurementType" = 'DURATION' AND "defaultDurationSeconds" BETWEEN 1 AND 86400 AND "defaultDurationSeconds" IS NOT NULL));
ALTER TABLE "WorkoutExercise" ADD COLUMN "measurementType" "MeasurementType" NOT NULL DEFAULT 'REPETITIONS', ADD COLUMN "targetDurationSeconds" INTEGER;
ALTER TABLE "WorkoutExercise" ADD CONSTRAINT "WorkoutExercise_duration_target" CHECK (("measurementType" = 'REPETITIONS' AND "targetDurationSeconds" IS NULL) OR ("measurementType" = 'DURATION' AND "targetDurationSeconds" BETWEEN 1 AND 86400 AND "targetDurationSeconds" IS NOT NULL));
ALTER TABLE "ExerciseSession" ADD COLUMN "measurementType" "MeasurementType" NOT NULL DEFAULT 'REPETITIONS', ADD COLUMN "targetDurationSeconds" INTEGER;
ALTER TABLE "ExerciseSession" ADD CONSTRAINT "ExerciseSession_duration_target" CHECK (("measurementType" = 'REPETITIONS' AND "targetDurationSeconds" IS NULL) OR ("measurementType" = 'DURATION' AND "targetDurationSeconds" BETWEEN 1 AND 86400 AND "targetDurationSeconds" IS NOT NULL));
ALTER TABLE "SetLog" ADD COLUMN "measurementType" "MeasurementType" NOT NULL DEFAULT 'REPETITIONS', ADD COLUMN "targetDurationSeconds" INTEGER;
ALTER TABLE "SetLog" ADD CONSTRAINT "SetLog_duration_target" CHECK (("measurementType" = 'REPETITIONS' AND "targetDurationSeconds" IS NULL) OR ("measurementType" = 'DURATION' AND "targetDurationSeconds" BETWEEN 1 AND 86400 AND "targetDurationSeconds" IS NOT NULL));
ALTER TABLE "SetLog" ADD COLUMN "actualDurationSeconds" INTEGER;
ALTER TABLE "SetLog" ADD CONSTRAINT "SetLog_duration_actual" CHECK (("measurementType" = 'REPETITIONS' AND "actualDurationSeconds" IS NULL) OR ("measurementType" = 'DURATION' AND "actualReps" IS NULL AND ("actualDurationSeconds" IS NULL OR "actualDurationSeconds" BETWEEN 0 AND 86400)));
CREATE OR REPLACE FUNCTION publish_exercise_revision(identity_id UUID, source TEXT DEFAULT 'VERIFIED')
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE identity_row "Exercise"; revision_id UUID;
BEGIN
 SELECT * INTO STRICT identity_row FROM "Exercise" WHERE id = identity_id FOR UPDATE;
 INSERT INTO "ExerciseRevision" ("exerciseId", "version", provenance, snapshot)
 SELECT identity_id, COALESCE(MAX(version), 0) + 1, source,
 jsonb_build_object(
 'measurementType', identity_row."measurementType", 'defaultDurationSeconds', identity_row."defaultDurationSeconds",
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


-- Units follow the immutable revision pin, never current mutable catalogue metadata.
CREATE FUNCTION validate_measurement_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE pinned_type TEXT;
BEGIN
 SELECT COALESCE(snapshot->>'measurementType', 'REPETITIONS') INTO pinned_type FROM "ExerciseRevision" WHERE id = NEW."exerciseRevisionId";
 IF NEW."measurementType"::text IS DISTINCT FROM pinned_type THEN RAISE EXCEPTION 'Measurement differs from pinned exercise revision'; END IF;
 IF TG_OP = 'UPDATE' AND (NEW."measurementType" IS DISTINCT FROM OLD."measurementType") THEN RAISE EXCEPTION 'Published measurement units are immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER zz_workout_measurement BEFORE INSERT OR UPDATE ON "WorkoutExercise" FOR EACH ROW EXECUTE FUNCTION validate_measurement_revision();
CREATE TRIGGER zz_session_measurement BEFORE INSERT OR UPDATE ON "ExerciseSession" FOR EACH ROW EXECUTE FUNCTION validate_measurement_revision();
CREATE FUNCTION validate_set_measurement() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE parent "ExerciseSession";
BEGIN
 SELECT * INTO STRICT parent FROM "ExerciseSession" WHERE id = NEW."exerciseSessionId";
 IF NEW."measurementType" IS DISTINCT FROM parent."measurementType" OR NEW."targetDurationSeconds" IS DISTINCT FROM parent."targetDurationSeconds" THEN RAISE EXCEPTION 'Set measurement differs from session'; END IF;
 IF NEW."measurementType" = 'DURATION' AND NEW."completedAt" IS NOT NULL AND NEW."actualDurationSeconds" IS NULL THEN RAISE EXCEPTION 'Completed duration set requires seconds'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER set_measurement BEFORE INSERT OR UPDATE ON "SetLog" FOR EACH ROW EXECUTE FUNCTION validate_set_measurement();
COMMIT;
