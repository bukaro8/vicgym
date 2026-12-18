# Workout completion and recovery

## Completion protocol

Set changes, extra sets, extra exercises, and cardio changes persist their local
snapshot and outbox entries in one IndexedDB transaction. Finishing freezes the
snapshot and writes one `COMPLETE_WORKOUT` mutation in the same transaction.
Repeated finish clicks reuse that pending operation. Background-sync registration
and network synchronization do not block navigation to the locally saved summary.

The server validates the snapshot against the authenticated user's session and
immutable load snapshots. Extra exercises must reference available catalogue
entries. All set, cardio, and completion writes run in the same PostgreSQL
transaction as the existing `ClientMutation` idempotency record. A failed field
rolls back the entire completion operation. Replaying an accepted operation with
the same ID and payload returns its existing receipt; a changed payload is rejected.

The local summary opens server history only after receiving an applied/duplicate
receipt for its own completion operation. A globally empty queue is not proof of
completion. Rejected or merely acknowledged operations remain locally available
for review. An accepted snapshot supersedes earlier set/cardio operations for that
session; timer errors remain separate because the snapshot does not replace raw
timer events.

Requests have a 45-second timeout. Temporary database failures and network failures
retain retryable work. Foreground retries back off from 5 to 60 seconds, with
additional retries on startup, focus, reconnection, and new outbox work. Browsers
supporting Web Locks coordinate upload across tabs. Account changes stop the old
upload flow before processing acknowledgements for the newly selected account.

## Recovery

The local summary offers **Export saved workout**, **Retry upload**, and, for a
rejected completion snapshot, **Review local workout**. Export includes the local
workout and pending payloads; treat the downloaded file as personal data.

Reviewing a local workout allows corrections before submitting a new completion
operation. The original rejected completion payload remains queued until a valid
snapshot is accepted. Do not reset browser storage to resolve synchronization.

Already-completed server sessions are not overwritten by a different completion
operation. Existing incidents in which older clients discarded updates require
comparison of exported local data and server history. This release cannot recreate
data that no longer exists on either side. A completed-session conflict remains
visible and requires reconciliation; retrying it does not overwrite history.

## Deployment and validation

No Prisma migration or production data reset is needed. Deploy server and client
together; reload the installed PWA to use snapshot completion. Older clients retain
the previous mutation protocol and do not gain the new completion guarantee until
updated.

Run `npm run check`, `npm run db:validate`, and `npm run build`.
`npm run verify:completion` requires a seeded, migrated, isolated PostgreSQL database
whose name ends in `_test`. It checks rollback on an invalid later set, typed loads,
cardio, duplicate receipt replay, completed-history protection, and ownership.
It creates and removes only its own test user's records. The GitHub validation
workflow supplies this database automatically.

Real mobile/browser interruption tests remain required before calling the release
fully production-verified. This implementation does not introduce a general
cross-device revision/merge protocol. Competing completion requests are rejected,
but concurrent in-progress edits across devices still need an explicit policy.
The separate legacy direct-finish route remains for older callers; modern clients
use snapshot completion through `/api/sync`.

## Subsequent optimisation work

Further work from the review includes a browser end-to-end suite, a cross-device
revision protocol, an admin reconciliation/diagnostics screen, paginated history,
measured database index changes, active-versus-elapsed duration semantics, durable
email jobs, broader authentication rate limits and expiry cleanup, and deployment
jobs separated from application startup. Backup and restore must be verified in
the deployment environment. These are not implied to be implemented by this change.

## Intelligent training and progression

Exercise Insights uses recorded, synchronised sets. A comparison series is keyed
by exercise identity, actual measurement and load convention, and pinned movement
configuration. The configuration includes equipment IDs, repetition convention,
load multiplier and movement instructions. A media or muscle metadata update can
share history if that configuration is identical. Reconstructed definitions
apply only to workouts started after the definition was created. Records without
enough evidence stay in workout history. Selector levels stay in selector units.

### Deterministic rules

The engine compares the top recorded set for display. It evaluates individual
working sets by set number when proposing targets. Historical records without a
classification can supply a baseline. An increase requires explicit working-set
classification, confirmed absence of discomfort, sufficient RIR on consecutive
matches and a configured repetition range. Repetitions progress first. When all
matched sets reach the upper target, the engine can use the next confirmed
equipment setting and reset the repetition target to the lower bound. A below-range
set at zero RIR can prompt a step down. A disagreement between changes in reps and
resistance leaves the direction uncertain. A lower set count alone carries no
strength signal.

Members can configure the repetition range, required matches, RIR threshold,
minimum interval, maximum kilogram step and training-break threshold. Objective defaults are starting
points. Confirmed resistance values are tied to an exercise revision and its
equipment. They define the permitted steps and ceiling. Straight, pyramid and
reverse-pyramid patterns constrain the proposed set sequence without adding sets
or exceeding an independently supported load. Users can apply a target to an
unfinished row or explicitly publish verified targets for future workouts. Future
targets are stored on a new personal programme version. A trainer publication
can supersede those targets. Existing sessions stay pinned to their version.

The Epley estimate is limited to positive kilogram loads with one to ten
completed reps, zero reported reps in reserve and no reported discomfort.
It uses the entered convention, such as kilograms per dumbbell. Additional
resistance, selector levels, bodyweight and timed holds are excluded from this
estimate. The estimate is a display value and does not set the next weight.

### Workload and recovery

Weekly workload reports primary and secondary working sets separately and shows
unclassified sets. It compares recent recorded performances in matched contexts
and flags overlapping work for review when reported volume rises without a clear
performance gain. This cue can prompt a review of diminishing returns. There is
no universal weekly ceiling and workload reports never cut sets.

Exercise position and preceding planned sets provide a coarse context for
comparing exposures. Repetition loss across matched sets can support a rest
suggestion. Configured rest is a target. Elapsed time since a workout is measured
from recorded timestamps. The recovery check-in is self-reported and applies for
24 hours. Training breaks, short intervals, fatigue check-ins and discomfort can
withhold progression. Deload reports are excluded from progression comparisons.
The app does not assign biological recovery or injury scores.

Cached insights include a London update timestamp. Opening a workout online
refreshes the cache. IndexedDB checks local timestamps and queued mutations in
the same transaction that installs the snapshot. Publishing requires an online,
authenticated confirmation and revalidation against the current catalogue and
equipment settings.

### Scientific references and limits

- [Zourdos et al. on repetitions in reserve](https://pubmed.ncbi.nlm.nih.gov/26049792/)
  supports collecting RIR as a separate self-report. VicGym treats missing RIR as unknown.
- [LeSuer et al. on estimating 1RM](https://paulogentil.com/pdf/The%20Accuracy%20of%20Prediction%20Equations%20for%20Estimating%201-RM%20Performance%20in%20the%20Bench%20Press%2C%20Squat%2C%20and%20Deadlift.pdf)
  compared prediction equations across lifts. Estimates vary by exercise and person.
- [Schoenfeld et al. on load](https://pubmed.ncbi.nlm.nih.gov/28834797/),
  [weekly volume](https://pubmed.ncbi.nlm.nih.gov/27433992/) and
  [rest intervals](https://pubmed.ncbi.nlm.nih.gov/26605807/) motivate recording
  those variables distinctly. The studies do not validate VicGym's exact thresholds.
- [Nunes et al. on exercise order](https://pubmed.ncbi.nlm.nih.gov/32077380/)
  supports tracking order as context. Planned preceding sets are an approximation.
- The [Gravl algorithm overview](https://gravl.ai/blog/how-gravl-algorithm-works),
  [resistance insights](https://gravl.ai/help/gravl-science-understand-your-recommended-weights)
  and [recovery guide](https://gravl.ai/help/gravl-muscle-fatigue-and-recovery)
  provide product references. VicGym uses its own rules and does not transfer
  estimates between exercises.

The regression replay checks safety rules and data integrity on isolated historical
fixtures. It does not establish clinical effectiveness or validate recommendations
for every coaching population.
