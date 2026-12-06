# Exercise catalogue corrections — December 2026

## Definitions and history

- `seated-leg-curl` retains its identity, bilateral definition, revisions and all recorded history. New `single-leg-seated-leg-curl` inherits its machine and muscle associations (primary hamstrings, secondary calves), uses `PER_SIDE`, and counts one logged set as both legs. The repetition value applies to each leg, never their sum. Use the weaker leg to choose the shared count; notes can record differences. Independent left/right counts are not introduced. The volume multiplier doubles the source convention; selector levels are still never converted into kilogram volume.
- `incline-dumbbell-press` retains all existing media associations, illustration bytes and video. Its stored illustration URL is valid (HTTP 200). The responsive image renderer previously placed spaces and commas from its legacy filename unescaped into `srcset`, breaking candidate parsing. Path segments are now encoded without double encoding; existing CDN delivery is unchanged.
- `lat-pulldown` retains its identity/slug and receives a new immutable revision using `KILOGRAM` / `ADDITIONAL_WEIGHT`, multiplier 1. The machine remains fixed at level 12; the recorded value is only the **total added dumbbell mass**, summed across added dumbbells. Zero means no added mass. Machine and dumbbells are required equipment. The fixed setting is not entered, converted, added to kilograms or treated as total machine resistance. Instructions and technique guidance describe the convention.

`Additional weight (kg)` is a supported load-entry mode in administration, programme configuration, workout logging, review and progress presentation. The existing typed load checks, prefill queries and progress series separate tracking type AND entry mode. Old machine-level sets remain machine-level sets; neither a starting weight nor any conversion factor is inferred. Historical sessions stay visible even before the first compatible added-kilogram session; old selector values retain their L-level labels. Added-weight kg-rep volume measures the added mass only and excludes the fixed machine resistance.

Per-side metadata for workout preparation comes from the pinned exercise revision. It is an optional addition to offline snapshots; existing payloads, set IDs and pending mutations remain supported. Live and offline input labels explain the shared per-leg/side repetition convention.

## Migration and explicit import

Migration `20261206193000_additional_resistance` adds one PostgreSQL enum value only. It does not change any catalogue rows, programmes or workout records. Normal migration-only startup remains unchanged.

Catalogue data changes use tracked, checksum-protected import version `exercise-corrections-2026-12-06`. The explicit import creates one exercise and publishes new revisions using the existing database publisher. It preserves bilateral rows, existing exercise IDs/slugs, media references and old revision snapshots. It rejects unexpected conventions, an existing single-leg slug or a stale expected pulldown revision. Generic library edits still cannot silently change a published identity's load/rep semantics. Repeating the correction or older catalogue installation cannot overwrite the corrected/admin-managed data.

For a local test database, after migrations and initial installation/admin bootstrap:

```sh
npm run catalogue:correct                       # inspect only
npm run catalogue:correct -- --apply             # catalogue changes only
# Equivalent explicit tracked import:
npm run catalogue:import -- exercise-corrections-2026-12-06
```

An active administrator account is required. No production data import occurs automatically during deployment.

## Existing programme cut-over

Existing programme versions remain pinned to their original measurement conventions. Two in-progress production workouts were identified before this change; they must keep their original settings and remain synchronisable.

A separate explicit operator option can publish/activate new versions of active trainee programmes for **future** workouts:

```sh
npm run catalogue:correct -- --apply --refresh-active-programmes \
  --expected-lat-revision=REVIEWED_CATALOGUE_REVISION_UUID
```

Run it only when that cut-over is authorised. It reuses builder draft/save/preview/publication services, preserves programme structure, sets/reps/rest, clears the new pulldown's planned resistance, and updates only its revision/load convention and related coaching/progression guidance. Old selector levels are never starting kilogram weights. Existing programme versions, in-progress workouts, historical sets and pending offline mutations remain untouched. It refuses newer inactive versions, incompatible existing slot conventions or concurrent programme changes. A repeat skips programmes already using the corrected convention. Disabled accounts are excluded; their future cut-over needs review when reactivated. Partial failures can leave private drafts and are reported; prior successful publications are not repeated.

## Production safety and rollback

Before deployment/import, take a host-local custom-format database backup, inspect/checksum it, and restore into an isolated PostgreSQL container. Rehearse the additive migration and correction against that copy, including the optional programme cut-over. Compare existing table fingerprints after the enum migration and existing user/profile/workout/set/rest/media fingerprints after correction. Keep dumps on the host; never place them in the repository or local development database.

The reusable CLI can be bundled with the existing esbuild dependency for an operator container:

```sh
npx esbuild scripts/apply-exercise-corrections.ts --bundle --platform=node \
  --format=esm --packages=external --outfile=/tmp/vicgym-exercise-corrections.mjs
```

Run the bundle from a directory below `/app` in the deployed container so its external dependencies resolve against existing `node_modules`. Inspect without `--apply` first. Run only against the intended database; do not print environment variables or credentials. Preserve the bundle checksum and operation receipt. No recurring seed, new storage, Cloudinary upload or infrastructure is needed.

Before data cut-over, application rollback can retain the unused additive enum. **After ADDITIONAL_WEIGHT records exist, do not roll back to a container whose generated Prisma client does not support that value.** Keep this compatible application version and fix forward. Existing old programme versions can be explicitly reactivated through the supported admin workflow without rewriting history. Restoring the backup is disaster recovery, not routine rollback: it can lose later valid workouts and must reconcile pending/offline records under a controlled recovery plan.

Validation covers encoded thumbnail candidates, load labels, per-side inputs, offline storage, old selector-level completion after cut-over, no cross-convention prefills/progression, repeatable imports, bilateral and immutable revision preservation, future-only programme publication and unchanged historical records. Production programmes are updated only if the separate future-workout choice is authorised.
