# Catalogue capability expansion — local review

## Implementation

- `MeasurementType` separates `REPETITIONS` (the default for every old row) from `DURATION`. Exercise defaults, immutable revision snapshots, programme slots, performed sessions and sets carry the type. Seconds have separate target/actual fields; actual repetitions remain null for duration work. Old required target-repetition columns are retained as compatibility placeholders and are ignored for duration work.
- Admins choose measurement and default seconds, preview and publish normally. Published identities cannot change units; duplicate the exercise for a different measurement convention. Default seconds may change through a new revision without changing old programmes or sessions.
- Programme JSON creation and patches accept `targetDurationSeconds` instead of `targetReps`. Units are checked against the catalogue on creation and the pinned programme configuration for changes. Repetition JSON continues to work unchanged. Previews and programme screens display seconds.
- Workout sets accept actual seconds, including manual correction. A separate per-set countdown supports start, pause, resume, reset and “Use elapsed seconds”. Wall-clock deadlines survive background throttling and are saved to browser storage where available. Reaching zero does not claim completion automatically: the user records seconds and saves the set. Rest timers start after set completion using the existing rest flow.
- Optional offline fields preserve IndexedDB and pending mutation compatibility. The server derives units from its session or the prepared revision, not from an arbitrary client claim. Legacy payloads retain repetition semantics. Full completion snapshots include duration; mixed units are rejected. No queued mutations or active workouts are rewritten.
- Duration sets contribute completed-set and muscle counts, and exercise work seconds are displayed in activity/history. Progress history includes seconds and a duration trend. They never contribute repetitions or kilogram-repetition volume. Weighted holds may retain their load convention, but still have no kg-rep volume. Seconds describe each logged set; unilateral holds should be logged as separate sets for each side.
- Initial AI prompts, deterministic starter generation and weekly Coach Review include duration configuration. Initial prompts now include primary/secondary muscles; all equipment requirements gate availability in import validation and both coaching workflows.
- Trapezius, hip abductors and serratus anterior are reference catalogue rows. Dynamic muscle filters and revision-based statistics support them directly. The existing radar groups trapezius under Back, hip abductors under Hips and serratus anterior under Chest; the breakdown explains these groupings.
- Equipment gains BENCH, PLATE, RACK and PLATFORM types alongside existing BARBELL. Multiple requirements use the existing join table. Library admins can confirm availability with authenticated, same-origin controls.

## Additive migrations

1. `20261205090000_catalogue_capability_types`: adds the measurement enum and four equipment enum values.
2. `20261205091000_exercise_duration`: adds default/target/actual seconds and measurement columns, extends revision publication, and adds unit/target constraints and revision/session/set guards.

No existing revision JSON is changed. Missing measurement fields in old snapshots mean repetitions. No exercise IDs, slugs, programmes, recorded measurements or workout pins are changed. Existing plank identities are **not** converted from repetitions into timed holds automatically.

The migrations do not install reference catalogue data. A separately tracked, repeatable `v2-capabilities-1` import adds three muscles and six equipment identities. It preserves existing rows, custom names and availability, and keeps the original `v1-baseline` seed content/checksum frozen. It corrects STEP to BENCH only for the exact known migration-created bench rows (matching legacy notes); IDs and availability stay intact. Existing adjustable bench slug `incline-bench` is reused rather than creating an alias identity. New equipment starts unavailable until confirmed in the library. No exercise muscle associations are reassigned automatically.

## Deployment procedure after approval

No deployment or production commands have been executed for this change.

Before deployment, drain/stop writes and take an encrypted, off-host database backup using the established Phase 1 backup procedure. Confirm the backup can be restored into an isolated database with `pg_restore --exit-on-error`, and retain the current application image. Have both users sync pending workouts before enabling new duration exercises, while preserving all local data if any mutation needs attention.

The existing startup migration mechanism applies the two schema migrations. It still performs no recurring catalogue import. After deploying the compatible application, explicitly install reference rows once:

```sh
npm run catalogue:import -- v2-capabilities-1
```

For a fresh empty installation, run the normal migrations, `npm run catalogue:install` (now installs baseline followed by the capability release), then the separate admin bootstrap. Do not rerun baseline reseeding through older containers. Confirm physical equipment availability in Admin → Exercise library before publishing exercises that require it. Fitify reconciliation outputs and videos remain independent; this release does not bulk-import them.

Example duration configuration inside an existing programme JSON format:

```json
{
  "exercise": "approved-duration-exercise-slug",
  "sets": 3,
  "targetDurationSeconds": 30,
  "load": null,
  "restSeconds": 60,
  "autoRest": true,
  "position": 1
}
```

The slug must refer to a published duration exercise. Never encode seconds in `targetReps` or use rest as work duration.

## Rollback and compatibility

Keep additive columns/types and old snapshots in place. Prefer a forward fix using this measurement-aware client. Before new reference enum values or duration data are used, a previous application can continue legacy repetition workouts with the expanded database. After capability import or duration publication, older binaries/clients cannot reliably interpret the new equipment enums or units: do not route new duration workouts to them. If rollback is unavoidable, stop writes, preserve the current database and outboxes, and restore the predeployment backup with its matching image into an isolated recovery environment before switching traffic. Reconcile workouts recorded since the backup; never drop duration fields or rewrite seconds as reps to make an old binary work.

## Validation

- Prisma generation/validation, ESLint and TypeScript pass. The complete Vitest suite passes: **75 files, 331 tests**.
- `scripts/verify-catalogue-capabilities.ts` uses only an explicitly supplied localhost database ending in `_test`, requires it to be empty, and applies migrations. It tests a populated legacy upgrade, unchanged revision JSON, repeatable catalogue import, preserved admin edits, new equipment types, pinned duration session creation, offline set replay, complete-workout snapshots, duration history, invalid mixed-unit rejection, immutable revisions and historical muscle statistics after reclassification.
- The integration regression ran against a disposable PostgreSQL 17 container, not the configured application database.
- Webpack production build and standalone packaging pass (`npm run build -- --webpack`). Default Turbopack build is blocked by the execution environment's worker-port permission restriction, including an escalated retry. Build configuration is unchanged.
- No production data was accessed or modified, and nothing was committed, pushed or deployed.

## Remaining limits

- Duration supports integer seconds (0–86,400 actual, 1–86,400 target), not distance, cadence, assisted load or exercise-specific bodyweight fractions.
- The work countdown is a device timer. If browser storage is unavailable it still runs, but cannot survive reload; it is not a background alarm or cross-device timer. Manual seconds entry remains available. Countdown expiry requires explicit user confirmation.
- Physical equipment must be confirmed by the administrator. Existing bench rows with custom metadata retain their old type and need explicit review.
- Mobile real-device countdown/background behaviour and cached-client refresh should receive a final acceptance check before enabling the new imported catalogue.
