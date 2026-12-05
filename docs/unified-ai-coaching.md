# Unified AI coaching — Phase 6.1

Administrators can open a trainee and choose **Create a personalised programme**, **Review and optimise the existing programme**, or **Manage coaching profile**. The existing weekly Coach Review and legacy JSON workflow remain available. No AI provider integration, payment integration or new infrastructure is introduced.

## Verified findings

The original external exporter queried `OnboardingProfile` and returned `profile: null` if it did not exist. Programme ownership/activation can bypass onboarding; the prior trainee page displayed a brief but provided no editor. Read-only production aggregates on 5 December 2026 confirmed one of five trainees had an active programme without a profile. Personal data cannot safely be reconstructed from a programme.

The external export now always includes a profile object with explicit unknown values, its source, required missing information and optional missing preferences/priorities. Core objectives, experience, frequency, session duration and confirmation of limitations are needed before a generation prompt or AI draft import. Completed onboarding answers are reused; an explicit administrator review can mark limitations unknown again. Context remains downloadable for inspection when incomplete. Administrator notes are included in exports: review all free text before sharing it externally.

## Profile and restrictions

`OnboardingProfile` remains the single profile record. The editor reuses goal, experience, training frequency, session length, preferences, priorities and limitation fields. New fields cover free-text objectives, preferred weekdays (0=Monday), exercise restrictions, excluded exercise identities, selected equipment, administrator notes, limitation confirmation and last administrator/review time. Profile saves use optimistic timestamps and serialisable transactions. They preserve onboarding completion/path, anthropometrics, original additional notes, requests and programme assignments. Creating a missing row does not mark onboarding complete or invent answers.

The default equipment scope inherits globally available gym equipment. An explicit restricted selection requires **every** exercise equipment item to be selected; an empty selection permits equipment-free exercises only. Excluded exercise identities and equipment restrictions filter both coaching catalogues and are rechecked on AI validation/import and builder publication. Prose restrictions require administrator judgement and AI prompt guidance; they are not a medical or natural-language rules engine. Existing assigned programmes and pending workout mutations remain executable; profile edits never rewrite workouts. Assigning an already published version remains an administrator decision.

Profile pages, reads, writes, exports, validation and imports enforce administrator authority. Mutations require same-origin JSON and bounded payloads. Profile responses and coaching exports are not cached. Existing trainee workout logging, ad-hoc exercise logging and ready-made programmes are retained.

## Review and publication

New-programme mode creates an independent draft. Review mode reuses the active programme identity and pins the draft's base/source version. The external JSON contract is unchanged: ordered complete programme proposals using current exercise/revision pairs. The UI carries the exported base-version receipt separately; it is not AI-controlled JSON. A changed assignment, stale base, wrong programme slug or a newer published but inactive version prevents import. Import never publishes or activates. Identical imports reuse unchanged drafts; edited drafts are retained separately. The existing builder provides editing, preview, approval and optional assignment.

Review exports embed the existing weekly analysis (last completed London week), up to three historical programme compositions, comparable exposures from twelve weeks, muscle sets/volume, ordered per-set effort and successful/missed sets. They suppress the legacy patch schema and duplicate catalogue in that embedded report. The context also includes the latest twelve completed synchronised workouts (at most twenty sets per exercise), with scope limitations explicitly labelled. Pending offline mutations and unfinished workouts are not exported.

Prompts distinguish actual completed work from plans, preserve demonstrated capacity and successful slots, and require evidence for significant volume/frequency/exercise changes. Existing effort/progression guidance is reused. Historical classifications and loads remain pinned evidence; new proposals must use current eligible exercise revisions and preserve units and per-side/per-dumbbell conventions. Missing loads and actual repetitions remain unknown; a completed set with missing actual repetitions is no longer displayed as if its target was achieved. Incomplete performance measurements cannot establish a progression trend. Administrator review is still necessary: training quality and rationale are not deterministically verified by the JSON validator.

## Duration corrections

Read-only production aggregates confirmed completed rest acknowledgements delayed by days (maximum approximately 6.7 days) and multi-day workout logging spans. `completedAt - startedAt` for a rest timer measured an acknowledgement interval, including offline delay and pauses, rather than reliable recovery time.

Weekly reports now show configured timer targets plus recorded finite adjustments, not elapsed acknowledgement spans. Some historical adjustment-to-zero/restart events are incomplete, so these are labelled **timer targets**, not measured actual rest. No historical rest records are rewritten.

Workout reporting uses start to last completed set/stopped cardio, excluding finalisation delay. A conservative coaching-only heuristic flags a span over six hours or a gap over one hour (including start to first activity) as uncertain, retains the raw span, and excludes it from the reliable time total. Missing activity is unknown. This does not estimate active work or reconstruct missing time. Ordinary session spans include rests/cardio; cardio must not be added again as extra session time. Other history/progress duration displays retain their existing calculation. Exercise duration remains separate from rest and kg-rep volume; timed sets are explicitly excluded from weekly kg-rep volume.

## Migration, deployment and rollback

Migration: `20261205190000_unified_coaching_profile`. Ten nullable/defaulted profile columns only; no identity changes, resets, deletes, backfills, reseeding or changes to workout/offline payloads. Existing profile values are preserved. Missing personal information must be entered by an administrator.

Before deployment, create a host-local custom-format `pg_dump -Fc --no-owner --no-privileges`, inspect it with `pg_restore --list`, record a SHA-256 checksum and restore it into an isolated temporary PostgreSQL container. Rehearse the additive migration there and compare every existing table's row count and hash, excluding only the ten added profile columns. Never expose the dump through the repository or copy production personal data into development fixtures. Follow the host backup/restore commands in [Coolify deployment](coolify-deployment.md).

Push after tests and the production build. Coolify applies `prisma migrate deploy` during the normal migration-only startup. No catalogue import or manual production data edits are needed. Confirm the image commit, healthy container, `/api/health` database readiness and unauthorised coaching/profile endpoints returning 401. Then an administrator can capture the missing profile and review real prompts; this deployment does not invent that trainee's answers.

For application rollback, deploy the previous migration-only container and retain the additive columns and captured profiles. Do not drop columns or restore a backup for an ordinary code rollback. Older coaching UI will not expose new fields or enforce their restrictions; restrict coaching administration until fixed forward. Never roll back to a pre-Phase-1 container that reseeds. Restore the verified backup only for proven data damage, under maintenance/read-only access, preserving any later valid workouts and pending client mutations through a separate recovery plan. A blind restore can lose post-backup training data.

## Validation

Targeted unit/component/API regressions cover profile readiness, missing rows, unknown limitations, equipment/exercise filtering, optimistic edits, role/origin/size checks, prompt modes, missing-profile UI, duration reliability, timer targets and timed-work volume exclusion. The populated PostgreSQL programme-builder regression also verifies same-programme review drafts, retry idempotency, stale-base rejection, restricted publication, unchanged assignments/history and old/new offline completion compatibility. Production backup rehearsal checks all 31 existing tables. No browser automation or production coaching/profile edits are used for this release.
