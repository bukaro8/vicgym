BEGIN;

ALTER TABLE "Exercise" ADD COLUMN "instructions" TEXT,
 ADD COLUMN "techniqueGuidance" TEXT,
 ADD COLUMN "defaultRestSeconds" INTEGER NOT NULL DEFAULT 90,
 ADD COLUMN "currentRevisionId" UUID;
CREATE TABLE "ExerciseRevision" (
 "id" UUID PRIMARY KEY DEFAULT gen_random_uuid(),
 "exerciseId" UUID NOT NULL REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "version" INTEGER NOT NULL,
 "provenance" TEXT NOT NULL CHECK ("provenance" IN ('RECONSTRUCTED', 'VERIFIED')),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "snapshot" JSONB NOT NULL,
 UNIQUE ("exerciseId", "version")
);
CREATE UNIQUE INDEX "Exercise_currentRevisionId_key" ON "Exercise"("currentRevisionId");
ALTER TABLE "Exercise" ADD CONSTRAINT "Exercise_currentRevisionId_fkey" FOREIGN KEY ("currentRevisionId") REFERENCES "ExerciseRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "ExerciseRequiredEquipment" (
 "exerciseId" UUID NOT NULL REFERENCES "Exercise"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 "equipmentId" UUID NOT NULL REFERENCES "Equipment"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
 PRIMARY KEY ("exerciseId", "equipmentId")
);
INSERT INTO "ExerciseRequiredEquipment" SELECT "id", "equipmentId" FROM "Exercise" WHERE "equipmentId" IS NOT NULL;
ALTER TABLE "WorkoutExercise" ADD COLUMN "exerciseRevisionId" UUID REFERENCES "ExerciseRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExerciseSession" ADD COLUMN "exerciseRevisionId" UUID REFERENCES "ExerciseRevision"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Call after all editorial fields and joins have been edited in the same transaction.
-- The identity row lock serialises publishers and revision numbering.
CREATE FUNCTION publish_exercise_revision(identity_id UUID, source TEXT DEFAULT 'VERIFIED')
RETURNS UUID LANGUAGE plpgsql AS $$
DECLARE identity_row "Exercise"; revision_id UUID;
BEGIN
 SELECT * INTO STRICT identity_row FROM "Exercise" WHERE id = identity_id FOR UPDATE;
 INSERT INTO "ExerciseRevision" ("exerciseId", "version", provenance, snapshot)
 SELECT identity_id, COALESCE(MAX(version), 0) + 1, source,
 jsonb_build_object(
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

CREATE FUNCTION immutable_exercise_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'Exercise revisions are immutable'; END $$;
CREATE TRIGGER exercise_revision_immutable BEFORE UPDATE OR DELETE ON "ExerciseRevision"
 FOR EACH ROW EXECUTE FUNCTION immutable_exercise_revision();
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 75 WHERE slug = 'incline-bench-pulls';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 60 WHERE slug = 'seated-incline-dumbbell-biceps-curl';
UPDATE "Exercise" SET "instructions" = 'Lie on a flat bench with dumbbells above the chest, palms facing each other. Keeping upper arms mostly still, bend the elbows to lower the weights beside the head, then extend the elbows to return.', "techniqueGuidance" = 'Keep shoulders stable and wrists stacked over elbows; use a controlled, comfortable range. Avoid flaring the elbows or letting weights drift over the face.', "defaultRestSeconds" = 60 WHERE slug = 'lying-dumbbell-triceps-extension';
UPDATE "Exercise" SET "instructions" = 'Set an adjustable bench to a modest incline. Lie back with feet planted and hold dumbbells above the upper chest using a supinated grip (palms facing you). Lower with control toward the upper chest, then press up smoothly.', "techniqueGuidance" = 'Use a light, manageable load while learning the grip. Keep wrists neutral, elbows comfortably tucked and shoulder blades supported; stop if the grip or shoulder position feels unstable.', "defaultRestSeconds" = 90 WHERE slug = 'reverse-grip-incline-dumbbell-press';
UPDATE "Exercise" SET "instructions" = 'Set an adjustable bench to a modest incline, lie back with feet planted, and hold dumbbells over the upper chest with palms facing forward. Lower to a comfortable depth, then press back up smoothly.', "techniqueGuidance" = 'Keep shoulder blades supported and wrists stacked over elbows. Avoid bouncing, excessive back arch, or painful range.', "defaultRestSeconds" = 90 WHERE slug = 'incline-dumbbell-press';
UPDATE "Exercise" SET "instructions" = 'Lie on a flat bench with dumbbells above the chest and a slight, fixed bend in the elbows. Open the arms in a wide arc to a gentle chest stretch, then bring the dumbbells together above the chest.', "techniqueGuidance" = 'Choose a lighter load than for pressing. Keep the elbow bend and shoulder position steady; do not lower beyond a comfortable stretch or turn the movement into a press.', "defaultRestSeconds" = 60 WHERE slug = 'dumbbell-chest-fly';
UPDATE "Exercise" SET "instructions" = 'Set an adjustable bench to a modest incline. Lie back holding dumbbells above the upper chest with a slight, fixed elbow bend. Open the arms in a controlled arc, then bring the dumbbells together above the chest.', "techniqueGuidance" = 'Use a light load, keep shoulders supported and elbows softly bent, and limit depth to a comfortable chest stretch. Avoid bouncing or turning the fly into a press.', "defaultRestSeconds" = 60 WHERE slug = 'incline-dumbbell-chest-fly';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 60 WHERE slug = 'incline-bench-reverse-fly';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'hammer-curl';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'concentration-curl';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-triceps-kickback';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-front-raise';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-shrug';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-reverse-fly';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-side-bend';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'jump-squat';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'v-up';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-triceps-extension';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'russian-twist';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-squat';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'floor-t-raise';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'renegade-row';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-thruster';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'triceps-press';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'chest-press';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'shoulder-press';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'machine-squat';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'leg-extension';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'lat-pulldown';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'biceps-curl';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'machine-abdominal-crunch';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'seated-leg-curl';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-chest-press';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'goblet-squat';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-romanian-deadlift';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'one-arm-dumbbell-row';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'standing-dumbbell-shoulder-press';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-biceps-curl';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'dumbbell-lateral-raise';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'barbell-bent-over-row';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'barbell-deadlift';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'push-up';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'bodyweight-squat';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'reverse-lunge';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'glute-bridge';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'step-up';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'hip-raises';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'calf-raises';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'plank';
UPDATE "Exercise" SET "instructions" = NULL, "techniqueGuidance" = NULL, "defaultRestSeconds" = 90 WHERE slug = 'lying-leg-raises';
INSERT INTO "Equipment" (id, slug, name, type, notes, available, "updatedAt")
VALUES (gen_random_uuid(), 'flat-bench', 'Flat bench', 'STEP', 'Weight bench required by catalogue movements', true, CURRENT_TIMESTAMP),
(gen_random_uuid(), 'incline-bench', 'Adjustable incline bench', 'STEP', 'Adjustable weight bench required by catalogue movements', true, CURRENT_TIMESTAMP)
ON CONFLICT (slug) DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'incline-bench-pulls' AND eq.slug = 'incline-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'seated-incline-dumbbell-biceps-curl' AND eq.slug = 'incline-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'lying-dumbbell-triceps-extension' AND eq.slug = 'flat-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'reverse-grip-incline-dumbbell-press' AND eq.slug = 'incline-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'incline-dumbbell-press' AND eq.slug = 'incline-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'dumbbell-chest-fly' AND eq.slug = 'flat-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'incline-dumbbell-chest-fly' AND eq.slug = 'incline-bench' ON CONFLICT DO NOTHING;
INSERT INTO "ExerciseRequiredEquipment" SELECT ex.id, eq.id FROM "Exercise" ex, "Equipment" eq WHERE ex.slug = 'incline-bench-reverse-fly' AND eq.slug = 'incline-bench' ON CONFLICT DO NOTHING;
-- Migration-time classifications are reconstructed, never asserted as original historical facts.
SELECT publish_exercise_revision(id, 'RECONSTRUCTED') FROM "Exercise" ORDER BY id;
UPDATE "WorkoutExercise" w SET "exerciseRevisionId" = e."currentRevisionId" FROM "Exercise" e WHERE e.id = w."exerciseId";
UPDATE "ExerciseSession" s SET "exerciseRevisionId" = e."currentRevisionId" FROM "Exercise" e WHERE e.id = s."exerciseId";

CREATE FUNCTION pin_exercise_revision() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE chosen UUID; owner UUID;
BEGIN
 IF TG_OP = 'UPDATE' AND OLD."exerciseRevisionId" IS NOT NULL AND NEW."exerciseRevisionId" IS DISTINCT FROM OLD."exerciseRevisionId" THEN
  RAISE EXCEPTION 'Published exercise revision pins are immutable';
 END IF;
 IF NEW."exerciseRevisionId" IS NULL THEN
  IF TG_TABLE_NAME = 'ExerciseSession' THEN
   IF NOT NEW."isAdHoc" THEN
   SELECT w."exerciseRevisionId" INTO chosen FROM "WorkoutExercise" w JOIN "WorkoutSession" s ON s."workoutDayId" = w."workoutDayId"
    WHERE s.id = NEW."workoutSessionId" AND w."exerciseId" = NEW."exerciseId";
   END IF;
  END IF;
  IF chosen IS NULL THEN
   SELECT "currentRevisionId" INTO chosen FROM "Exercise" WHERE id = NEW."exerciseId" FOR UPDATE;
   IF chosen IS NULL THEN chosen := publish_exercise_revision(NEW."exerciseId"); END IF;
  END IF;
  NEW."exerciseRevisionId" := chosen;
 END IF;
 SELECT "exerciseId" INTO owner FROM "ExerciseRevision" WHERE id = NEW."exerciseRevisionId";
 IF owner IS DISTINCT FROM NEW."exerciseId" THEN RAISE EXCEPTION 'Revision belongs to another exercise'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER workout_exercise_revision BEFORE INSERT OR UPDATE ON "WorkoutExercise" FOR EACH ROW EXECUTE FUNCTION pin_exercise_revision();
CREATE TRIGGER session_exercise_revision BEFORE INSERT OR UPDATE ON "ExerciseSession" FOR EACH ROW EXECUTE FUNCTION pin_exercise_revision();

CREATE FUNCTION validate_current_revision() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
 IF NEW."currentRevisionId" IS NOT NULL AND NOT EXISTS (
 SELECT 1 FROM "ExerciseRevision" WHERE id = NEW."currentRevisionId" AND "exerciseId" = NEW.id) THEN
 RAISE EXCEPTION 'Current revision belongs to another exercise';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER exercise_current_revision BEFORE INSERT OR UPDATE ON "Exercise" FOR EACH ROW EXECUTE FUNCTION validate_current_revision();

COMMIT;
