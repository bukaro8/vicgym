# Complete AI programme management — Phase 6.2

## Supported workflow

Admin → trainee → **Review and optimise the existing programme** (or **Create a personalised programme**) exports the exact generated `programme-draft` JSON Schema, examples, saved profile, completed performance and current eligible exercise revisions. Paste/upload the complete response, validate it, select whether to assign the result, then choose **Preview publication**. Review all changes and the complete proposed prescription, explicitly confirm, and approve publication here. Opening the visual builder remains optional. Import/preview alone creates only an administrator-owned draft; publication creates a new immutable version. Deployment never runs this workflow against production programmes.

The full-document contract already supported ordered days, ordered exercises, programme names and schedules. Phase 6.2 exposes complete publication in the AI workflow, exports stable day references and adds comprehensive before/after change descriptions to the shared publication preview. It reuses the existing draft, preview receipt, publication, assignment and authorisation services; no second publication engine is introduced.

## Complete JSON structure

The exported JSON Schema is generated from `src/lib/ai-programme.ts` and includes:

- `schemaVersion: 1`, `operation: "programme-draft"`.
- `programme`: `name`, immutable review `slug`, optional `notes` (coaching rationale).
- `days`: ordered objects with stable `slug`, editable `name`, optional exported `dayId`, and ordered `exercises`.
- `weeklySchedule`: Monday–Sunday array of seven listed day slugs/null (recovery), or null for rotation.
- Each exercise: current eligible `exerciseId`/`exerciseRevisionId`, `measurementType`, sets, exactly one repetition/duration target, typed load/null, rest, automatic rest, optional RPE, progression and coaching notes.

To rename a day, change its `name` and preserve its `slug`; copy the exported `dayId`. The optional UUID is validated against the selected base version and must match that slug. It is a source reference, not a new database primary key. Older proposals without `dayId` retain day editor keys by matching slugs. Version-scoped physical day records still receive new UUIDs when published, preserving historical/offline references. No identity migration is necessary.

Reorder day/exercise objects to reorder them. Add new day objects with new slugs and no `dayId`; omit old days to remove them. Update the schedule to remove references to removed days. Add/remove/replace exercises through the complete ordered exercise arrays. Keep at least one nonempty training day; do not schedule a removed day or provide seven recovery-only entries. In reviews preserve `programme.slug` and change `programme.name` to rename. Naming is snapshotted per version; activation updates the programme's current display name.

New prompts request an explicit complete schedule. For compatibility, omitted `weeklySchedule` continues to mean rotation, exactly as in the previous full-document importer. A change from a calendar schedule to rotation is visible in the preview. Existing Coach Review schemaVersion 1 patches and schemaVersion 2 creation imports remain unchanged; their limited patch contract is labelled and links conceptually to this complete workflow for structural changes. Examples in the exported prompt include repetition and duration prescriptions and explain replacements/removals; placeholder UUIDs must be replaced with exported eligible pairs.

## Approval and historical integrity

The AI page reuses `/api/admin/programmes` for publication. It imports/reuses an unchanged private draft, previews the exact persisted revision and displays all programme/day names, order changes, additions/removals, schedule, prescription/revision/unit changes, RPE, notes and progression before confirmation. Changing JSON, trainee, mode or assignment choice invalidates the local approval receipt. The server requires the current draft revision, unexpired preview token, explicit publication confirmation and unchanged programme/catalogue/assignment state. Review previews also recheck the exported active-version receipt within a serialisable transaction. A newer inactive version or changed assignment requires a fresh review. Identical publication retries remain idempotent through the existing service.

All personalisation operations remain administrator-only at page, API and service boundaries. Existing programmes, revisions, measurements and pending offline mutations are not rewritten. Removed days/exercises disappear only from the new version; existing active/offline workouts continue with their old definitions. Publication and optional assignment are administrator actions after deployment, never release scripts.

## Coach Brief and duration fixes

Saving the coaching profile refreshes the server-rendered trainee page. Coach Brief reads the current saved profile and includes objectives, preferred days, exercise restrictions, equipment scope, exclusions and administrator notes. Empty limitation details no longer hide the explicit unknown/none state. Original onboarding notes are labelled reference-only after an administrator review; current saved settings take precedence in the brief and AI prompt.

Dashboard totals and charts, progress overview, administrator trainee summaries/history and coaching reports use the same conservative duration policy: start to last completed set/stopped cardio, excluding finalisation delay. Missing activity timestamps, spans over six hours or gaps over one hour are excluded rather than replaced. Counts of completed workouts/sets remain intact. Totals round summed reliable seconds once; chart buckets round their own reliable totals. The UI labels these as logged session spans including rest/cardio, not measured active exercise time, and exposes excluded-session counts. Historical rest remains timer-target information, not reconstructed actual recovery time.

## Deployment and rollback

No Prisma/schema migration, data backfill, catalogue import or new environment variables. Normal Coolify migration-only startup remains unchanged. No production programme import, assignment or edit is part of implementation/deployment. Roll back to the preceding Phase 6.1 image if necessary, retaining all data. Older code cannot accept optional `dayId` in an external response; omit it or regenerate the response with the older prompt. Already published versions remain ordinary immutable programme versions supported by existing workout clients.

Relevant automated tests cover parser compatibility, stable day references, direct approval UI, current brief refresh, duration exclusions, authorisation and publication confirmation. The populated local PostgreSQL regression exercises full programme restructuring/publication, renaming, adding/removing/reordering days/exercises, schedule changes, parameter edits, stale receipt/version rejection, and byte-for-byte preservation of existing workout/set records and source versions. No browser automation or production programme changes are required for validation.

Phase 6.3 replaces the technical publication presentation with a shared [visual programme review](visual-programme-review.md): programme overview, day tabs, media cards, before/after comparisons, modified-only filtering and accessible approval controls. Technical records remain in Advanced details; publication safeguards and JSON contracts are unchanged.
