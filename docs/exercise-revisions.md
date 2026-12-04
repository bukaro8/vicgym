# Phase 2 catalogue revisions

## Data ownership and publication

PostgreSQL stores instructions, technique guidance, default reps/rest, current muscle joins and required equipment. Runtime readers no longer join catalogue rows to TypeScript fixtures. The fixture remains solely an explicit baseline installer. New exercises can be created with database writes and published through publishExerciseRevision in src/server/catalogue-revisions.ts, with no fixture edit or reseed.

Exercise is the stable identity and current editorial projection. ExerciseRevision is an immutable, numbered JSON snapshot containing the name, prose, defaults, load/rep semantics, muscle roles with captured names/slugs, and required equipment IDs/names. Capturing a complete document in one insert avoids partially published join rows. ExerciseRequiredEquipment provides current relational equipment references and availability queries. ExerciseMuscle remains the current editorial association. Both primary and secondary associations are captured in each revision.

Trusted catalogue writers must edit the projection and joins and call publishExerciseRevision in one database transaction. Publication locks the exercise identity, serialises numbering and switches currentRevisionId. Direct arbitrary edits without publication violate this writer contract. No public catalogue mutation endpoint or editor is introduced here. active=false archives an identity; existing programme execution and historical detail access remain available.

New programme slots are pinned by a database trigger, including writes from older application code. Imported updates preserve pins for unchanged/existing slots; newly selected exercises use the current revision. New performed slots inherit their programme slot's revision. Ad hoc work uses its prepared pin where supplied, otherwise the current revision. Pins must belong to their exercise and cannot be changed after assignment. Snapshots reject UPDATE and DELETE at the database level. An identity without a revision receives one when first pinned, allowing older writers to keep functioning.

## Migration and provenance

20261204170000_exercise_revisions adds columns, two tables, functions, constraints and pin triggers in a transaction. It copies existing primary equipment associations and adds flat/incline bench requirements for the previously source-configured movements. Bench inventory is initially available, matching the existing catalogue assumptions; verify it for the deployment.

Existing database names, rep/load policies, current muscle mappings, users, programmes, media, measurements and session state are retained. Previously source-only prose/rest and bench requirements are copied by a one-time SQL backfill. Missing prose remains null. The SQL payload is frozen in the migration. The Phase 1 baseline checksum is unchanged.

Every existing identity receives a RECONSTRUCTED revision and every old programme/performed slot is linked to that revision. This records migration-day classification, not a claim about the original workout's classification. Existing captured names, typed/null load snapshots and recorded weights are retained separately. Future deliberate publications use VERIFIED, which denotes a writer-accepted catalogue snapshot, not medical or anatomical verification. Weekly reports flag reconstructed classifications. Progress muscle totals use the pinned snapshot, including an explicitly empty muscle mapping.

## Offline compatibility and archival

Existing IndexedDB namespaces and schema versions remain supported. New optional revision IDs and default rest fields extend prepared snapshots and ad hoc mutations. Older prepared catalogues retain the prior generic 90-second fallback when they lack database rest defaults. Full workout completion accepts optional revision IDs while preserving old payload validation and measured values.

An archived/unavailable identity can still resolve a prepared ad hoc revision during replay. New clients supply their captured revision. Older clients use the latest revision available at session start, falling back to the reconstructed baseline for sessions predating this migration. Replaying performed programme slots continues using their server pins. This compatibility path preserves work done before archival; new catalogue selections require active status and all required equipment available. Client-supplied pins are checked against exercise ownership of the revision and cannot overwrite an existing performed pin.

## Deployment and rollback

Use the Phase 1 backup and isolated restoration procedure in catalogue-operations.md before deployment. Compare IDs, session/set counts, active pointers and legacy load values in the restored copy. Do not reset, reseed or run historical migration SQL on the live installation.

Deploy the reviewed image using the existing migrate-deploy mechanism. Existing installations need no catalogue import. Fresh installations continue to migrate, explicitly install the baseline, sign in and explicitly bootstrap the administrator. Migration locks/backfill duration depend on actual row counts; schedule a maintenance window if the restored production-sized rehearsal shows one is needed.

Prefer a Phase 2 compatible image for rollback. Keep the additive tables, pins, triggers and immutable snapshots. A Phase 1 image can write old-shaped rows and the triggers still pin them, but its old reports use live muscle joins and its source enrichment is incomplete. Therefore it is an emergency execution fallback, not historical reporting parity. Never roll back to a pre-Phase 1 entrypoint that reseeds on startup.

## Validation and limits

verify:revision-migration replays the migrations into a rolled-back isolated schema and checks a populated V1 fixture, active session, custom classification, reconstructed provenance and legacy weight. verify:revisions checks database-created exercises, multiple equipment requirements, old programme pins after reclassification/archival and immutable snapshots. CI runs both alongside the Phase 1 restart verifier and completion verifier.

Media references remain on stable exercise identities; historical image revisioning is outside this phase. Existing prose coverage is incomplete. Current projections require the publication contract above until an authorised editor is introduced. No measurements are converted or retrospectively split by side. Old browser clients can still display cached V1 catalogue text until refreshed; server reporting uses revision pins.

Validation performed locally for this change: Prisma schema validation, ESLint and TypeScript passed; all 286 tests passed. A fresh isolated PostgreSQL installation, explicit baseline installation, repeated startup preservation, immutable-revision regression, populated V1 migration regression and legacy workout-completion verifier passed. The production build passed with `npm run build -- --webpack`, emitting the existing Serwist/Browserslist critical-dependency warnings. Production database contents, production backfill duration and real device queues were not accessed or tested.
