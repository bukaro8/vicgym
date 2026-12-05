-- Catalogue data only. Explicit READ ONLY prevents application writes.
BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;
SELECT jsonb_build_object(
 'schemaVersion',2,'source','production-read-only','origin','https://gym.vicstack.uk','exportedAt',transaction_timestamp(),'readOnly',current_setting('transaction_read_only'),
 'exercises',(SELECT jsonb_agg(to_jsonb(e) || jsonb_build_object(
 'equipmentSlug',(SELECT slug FROM "Equipment" WHERE id=e."equipmentId"),
 'requiredEquipment',COALESCE((SELECT jsonb_agg(jsonb_build_object('equipmentId',q.id,'equipment',to_jsonb(q)) ORDER BY q.slug) FROM "ExerciseRequiredEquipment" r JOIN "Equipment" q ON q.id=r."equipmentId" WHERE r."exerciseId"=e.id),'[]'::jsonb),
 'muscles',COALESCE((SELECT jsonb_agg(jsonb_build_object('muscleId',m.id,'role',r.role,'muscle',to_jsonb(m)) ORDER BY m.slug) FROM "ExerciseMuscle" r JOIN "Muscle" m ON m.id=r."muscleId" WHERE r."exerciseId"=e.id),'[]'::jsonb),
 'media',COALESCE((SELECT jsonb_agg(to_jsonb(m) ORDER BY m.id) FROM "ExerciseMedia" m WHERE m."exerciseId"=e.id),'[]'::jsonb),
 'currentRevision',(SELECT to_jsonb(r) FROM "ExerciseRevision" r WHERE r.id=e."currentRevisionId")) ORDER BY e.slug) FROM "Exercise" e),
 'muscles',(SELECT jsonb_agg(to_jsonb(m) ORDER BY m.slug) FROM "Muscle" m),
 'equipment',(SELECT jsonb_agg(to_jsonb(e) ORDER BY e.slug) FROM "Equipment" e),
 'catalogueImports',(SELECT jsonb_agg(to_jsonb(c) ORDER BY c.version) FROM "CatalogueImport" c),
 'measurementTypes',enum_range(NULL::"MeasurementType"),'equipmentTypes',enum_range(NULL::"EquipmentType")
);
COMMIT;
