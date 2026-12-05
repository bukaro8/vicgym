# Visual programme builder

Admin → Programmes provides trainee programme management and private, reusable drafts. The expanded PostgreSQL catalogue is searched inside the editor, with aliases, muscle/equipment/measurement filters, thumbnails and on-demand media previews. No catalogue seed or new infrastructure is needed for new exercises.

## Authoring and publication

Create a programme, or edit/duplicate a published programme. New and duplicate programmes begin as unassigned drafts; assign an active trainee before publication. Editing preserves the original programme owner and slug. To assign a plan to another trainee, duplicate it: the new identity and future changes are independent of the source. Unassigned drafts can be retained and duplicated as reusable plans.

Draft edits autosave after a short idle interval. The header reports saving, saved or unsaved state. Save errors keep the visible edit; retry explicitly after correcting values. A conflict means another tab changed the draft: reload/open a fresh draft rather than silently overwriting it. Closing a page with unsaved changes invokes the browser warning. Draft authoring requires a connection; it is not an offline programme-editing system.

Days have stable draft keys and slugs. Renaming a day changes its label, not its slug. Add, duplicate, remove and reorder days; reorder exercises by dragging their handle with a mouse or touch, using arrow keys on the handle, or using the visible arrow buttons. Removing a day converts its calendar entries to recovery days. Duplicate exercise identities within a day are rejected, matching the existing execution model. Limits remain 20 training days, 50 exercises per day and 20 sets per exercise.

The optional seven-day schedule maps Monday–Sunday to a workout day or recovery. A workout can be scheduled more than once. Without a schedule, the programme uses its ordered rotation and analysis is explicitly labelled per rotation. Scheduling is guidance: the trainee retains manual day selection and can resume any already-active workout.

Exercise defaults come from the selected current catalogue definition. Repetitions and duration use distinct targets; rest remains a separate timer. Weight per dumbbell, total weight, machine levels, repetition conventions and volume multipliers retain their catalogue meaning. RPE targets accept 1–10 in half-point increments. Progression targets and coaching notes are exercise-specific text. Progression guidance does not automatically increase recorded loads, and numeric actual RPE collection is not introduced; the existing Easy/Moderate/Hard set effort remains intact.

Preview validates the complete saved draft, trainee, definitions, availability, load conventions and base version. It lists added, removed and renamed days, the complete ordered prescriptions, retained-definition warnings and activation choice. Publication requires explicit confirmation and a server-issued, expiring preview token. A programme/catalogue change after preview requires fresh review. Serialisable transactions and optimistic draft revisions prevent concurrent overwrites. Repeated publication requests return the original published version.

Publication appends a ProgramVersion. It never updates old day/slot records or workout pins. Activate for trainee is opt-in; publishing without activation preserves the currently active version. Activate the latest published version from the programme list when ready. Coach Review allocates the next unused version number even if a newer builder version has not yet been activated, preserving both versions. Activating a real programme also completes and associates an eligible pending initial programme request in the same transaction; no messages or welcome emails are sent automatically.

Archived programmes cannot be newly selected until explicitly activated again. Archiving clears only their active assignment; existing sessions, sets and offline queues remain available. A previously trained user is not forced back through onboarding merely because their programme was archived. Published drafts are read-only; edit the published programme or duplicate the saved draft for further work.

## Revisions, history and execution

New selections must use active, available, unmerged, current exercise revisions. Existing slots may retain their programme's original archived or superseded pins with a preview warning. An unrelated revision cannot be attached to an identity. New copies must resolve unavailable definitions before publication. Legacy null load snapshots and kilogram measurements are preserved for verified copied slots rather than inferred as machine levels.

Builder prescriptions snapshot RPE, progression targets and coaching notes into ExerciseSession at workout creation. Those fields are shown in programme review, live and offline workout logging, workout summaries and exercise history. Offline payload additions are optional; schema versions, store names, mutation IDs, completion receipts and set-log semantics remain compatible. Old clients may omit the guidance fields, and sync cannot replace server prescription targets with client values. Already prepared workouts retain their original version even after publication or archival.

New builder slots opt into explicit planned-load prefilling: a configured kilogram load or machine level takes precedence over previous performance. A blank planned load continues to use compatible previous sets. Existing programmes default to the original previous-performance precedence, and Coach Review copies the preference and guidance into subsequent versions. Duration countdown execution and actual progress/volume calculations continue through the existing workout code.

## Analysis

Workout duration estimates use three seconds per repetition, the configured work duration for timed exercises, both sides for per-side work, between-set rest and one minute per exercise transition. Warm-up/cardio and individual pace are additional. These are planning estimates, not recorded training time.

Coverage uses pinned revision classifications. Primary set exposures and secondary involvement are separate; muscle-group rows aggregate primary muscle exposures, so multi-primary exercises may appear more than once. Planned kg-reps follow existing load multipliers and never include seconds, machine levels or bodyweight work. Unknown loads remain explicit. Weekly frequency comes from the schedule, otherwise analysis covers one complete rotation. Simple chest/back and quadriceps/hamstring primary-set ratios and missing recovery/unscheduled days produce review flags, not automatic changes.

## Migration and deployment

Migration `20261205170000_visual_programme_builder` is additive. It adds ProgrammeDraft with owner/trainee/programme/version references, optimistic revision, JSON document, preview token and publication receipt; nullable programme-version name/schedule fields; nullable prescription guidance on planned/performed exercises; and `WorkoutExercise.preferPlannedLoad` default false. RPE bounds are checked in PostgreSQL. Existing programmes, versions, exercises, sessions, loads and media are not backfilled or rewritten.

Before pushing main (which triggers Coolify):

1. Create a PostgreSQL custom-format backup on the production host with restrictive permissions. Use the existing [backup/restore procedure](catalogue-operations.md), including checksum and archive-list checks. Do not download the production dump to a development machine.
2. Rehearse `pg_restore --exit-on-error --no-owner --no-privileges` into an isolated, disposable PostgreSQL container on that host, with no production volumes/network. Confirm expected table counts and remove only the temporary restore container.
3. Capture read-only counts/checksums for catalogue, programme, version, day, planned/performed exercise and set tables. Exclude only the additive columns from the post-upgrade comparison. A live user may add legitimate workouts during rollout; investigate changes instead of overwriting them.
4. Run Prisma validation, ESLint, TypeScript, unit/component tests, the migration regressions and production build. Commit/push main. The existing migration-only entrypoint applies the migration; do not reseed or manually import programmes.
5. Confirm Coolify's deployed commit and health, the migration checksum, `/api/health`, unchanged existing data, and Admin → Programmes. Verify the interface read-only in production; use the disposable local database for publication and assignment tests.

There are no new environment variables, storage mounts, dependencies or services. PostgreSQL holds drafts and prescriptions; existing Cloudinary delivery is reused. Catalogue/media collection folders remain excluded from the build.

For rollback, retain all additive tables/columns and new versions. Prefer a forward fix once the builder has been used. A previous revision-capable container can execute the same workout/set model but will not show schedule or guidance; older JSON patch writers may omit the new fields, so disable programme editing while using such an image. Do not run a pre-Phase-1 reseeding container. Never restore an old database over newer trainee workouts merely to roll back UI code. Disaster restoration requires the documented coordinated backup recovery procedure.

## Verification

`npm run verify:programme-builder` requires a disposable local database whose name ends `_test`. It tests a populated upgrade, unchanged historical rows, private and optimistic drafts, immutable/idempotent publication, stale previews and competing drafts, revision ownership, legacy loads, machine levels, duration, RPE/guidance snapshots, scheduled coverage, Coach Review preservation/version allocation, request association, archival/reactivation and active/offline workout compatibility. The existing catalogue/import and completion checks remain in CI.

The builder does not introduce direct AI generation, automatic progression changes, bulk assignment fan-out, calendar enforcement, collaboration between draft authors or an offline draft conflict-merging system.
