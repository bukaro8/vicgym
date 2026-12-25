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

See [ViGrow Training Methodology v1](training-methodology.md) for the versioned
product rules and [implementation audit](training-methodology-audit.md) for coverage.

Exercise Insights uses recorded, synchronised sets. Comparison series are keyed
by exercise identity, measurement, native load convention and pinned movement
configuration. Compatible metadata-only revisions can share history. Recorded
sets against a reconstructed movement definition can inform a starting baseline
when the stored conventions match, but they cannot qualify an increase. Unknown
or incompatible records remain in workout history.

### Deterministic rules

ViGrow considers the last three comparable working exposures across programme
versions and workout days. Empty, uncompleted and warm-up sets do not qualify.
Deload work does not replace the ordinary working baseline. Recent suitable
resistance and individual rep targets carry forward. An exercise’s weight hold
leaves this baseline available and pauses automatic recommendations to add load.

Repetitions progress first. The configurable v1 default for a resistance
increase is two consecutive complete exposures at the upper targets with
recorded Easy or Moderate effort and a confirmed next equipment setting. A
configured step ceiling limits increases in kilograms. Missing effort stays
unknown. Repeated high-effort misses or repeated declines after short rest
can justify a smaller confirmed setting or extra rest. Relevant discomfort or
structured restrictions withhold increases. Unmapped notes are surfaced for review.

Suggestions apply only to unfinished, untouched inputs. The published plan and
completed sets retain their original values. Online and prepared offline
workouts use the same engine and evidence to preview the next exposure.
Celebrations require recorded work and are deduplicated per account on each
device. Reduced-motion preferences disable their entrance animation.

### Workload and recovery

Weekly workload reports primary and secondary working sets separately and shows
unclassified sets. It compares recent recorded performances in matched contexts
and flags overlapping work for review when reported volume rises without a clear
performance gain. This cue can prompt a review of diminishing returns. There is
no universal weekly ceiling and workload reports never cut sets.

Exercise order remains available in the workload review as context. Repetition loss across matched sets can support a rest
suggestion. Configured rest is a target. Elapsed time since a workout is measured
from recorded timestamps. The recovery check-in is self-reported and applies for
24 hours. Training breaks, short intervals, fatigue check-ins and discomfort can
withhold progression. Deload reports are excluded from progression comparisons.
The app does not assign biological recovery or injury scores.

Cached insights include a London update timestamp. Opening a workout online
refreshes the cache. IndexedDB checks local timestamps and queued mutations in
the same transaction that installs the snapshot. Applying a suggestion updates only the current workout logger.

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
