# Visual programme review — Phase 6.3

The AI workflow and visual builder share the same publication review. After **Preview publication**, the administrator sees a visual programme overview, selectable workout tabs and compact exercise cards rather than technical change strings. Approval remains explicit and uses the existing immutable publication service.

## Overview and workout preview

The overview shows the programme name/version, prescribed frequency, weekly training/recovery schedule, exercise/working-set totals, estimated session range, coaching rationale and muscle distribution. Defined-plan totals are distinguished from scheduled weekly set exposures. Rotation programmes are labelled per rotation; no weekly frequency is invented. Estimates reuse `analyseProgramme` from the builder (work, between-set rest and transitions; warm-up/cardio additional) and are not recorded training times. Primary muscle exposures and secondary involvement remain separate; multiple primary classifications can contribute more than one exposure per set.

Workout tabs include added, renamed and removed days. Keyboard arrow/Home/End navigation is supported. Exercise cards show existing thumbnails, primary muscles, sets, repetitions or seconds, planned resistance and rest. Per-side targets retain their convention. Notes, effort targets, progression and automatic rest are also available. The existing inline media viewer mounts only when the administrator requests a movement preview; tab/filter changes unmount hidden cards. Its existing image fallback, muted looping, reduced-motion, visibility pausing and device playback preferences are preserved. No videos are fetched just because a card is displayed.

## Change comparisons

Added, removed, modified, reordered and likely replacement exercises have text badges and distinct visual accents. Previous/proposed values appear side by side on wider screens and stack on mobile; changed fields are highlighted individually. Renamed days keep stable slugs and show their previous display names. Removed days remain available as read-only comparison tabs. The modified-only filter hides unchanged exercises without hiding day-level changes.

Full-document AI proposals do not explicitly identify replacement intent. Only a single removed/added pair sharing the same position and a primary muscle is paired as a **likely replacement**; the UI asks the administrator to confirm intent. Ambiguous or unrelated additions/removals remain separate. This inference changes presentation only, never the imported programme.

Previous cards resolve pinned exercise revisions, including removed/deleted catalogue identities referenced by the source version. Current media associations are reused, as in the builder; media itself is not newly versioned. New programme analysis uses the proposed pins. The structured visual payload supplements the existing change record; it does not replace import validation or alter identity/revision semantics.

## Approval and technical details

A shared sticky approval bar identifies trainee/version and the assignment choice. It remains below the admin navigation while scrolling. Publication stays disabled until explicit confirmation; edits, stale receipts, catalogue/assignment changes and authorisation checks retain existing server protections. Cancel only closes the preview. The AI preparation section collapses after loading a preview, which receives keyboard focus.

UUIDs, revision IDs, raw JSON and complete technical change records live in an expandable Advanced section. Raw response paste and validation details are also expandable. The main interface shows human-readable names, prescriptions and actionable validation summaries. The AI page uses the same wide desktop layout as the builder while retaining mobile stacking and horizontal day navigation.

## Deployment and validation

No database/schema migration, backfill, catalogue import or new infrastructure/environment variables. Existing ProgrammeDraft JSON preview storage holds the additional presentation data. Old JSON import contracts and publication tokens remain compatible. Previously loaded clients can continue their existing workflow; refreshing loads the redesigned review. Older preview payloads show a refresh message and retain their advanced record.

Tests cover scheduled versus rotation counts, pinned previous names/classifications, parameter comparisons, conservative replacements, unchanged filtering, tab accessibility, lazy media mounting/unmounting, advanced-details visibility and explicit approval. The populated local programme-builder regression checks pinned visual data and removed-day cards alongside existing stale-version, immutable history and offline checks. Deployment uses normal migration-only startup; no production programme import, edit or assignment is executed. Read-only aggregate hashes can verify programme/workout preservation across deployment. Rollback to Phase 6.2 needs no data rollback; it ignores the additive visual fields in preview JSON.


## Interactive AI review

The AI publication preview supports editing proposed exercise prescriptions, adding
from the existing filtered catalogue, removal, replacement and ordering. Previous
cards remain read-only. Choose this day or all occurrences before editing; only
edited fields propagate. Replacement keeps position and pins the current catalogue
revision. Incompatible measurement/load values are cleared.

Totals, muscle coverage and before/after comparisons update immediately.
Administrator adjustments are labelled. Undo and restore-original controls apply
within the current review session. **Save changes and review** validates and saves
the existing draft, refreshes its publication receipt and clears approval. Explicit
administrator confirmation is still required to publish. No migration, AI API or
additional service is required.


## Catalogue discovery and image delivery

Exercises now has live multi-term search across names, aliases, muscles and
equipment, partial-word matching and one-edit typo tolerance for longer terms.
Muscle/equipment filters, result counts and incremental card loading keep the
expanded catalogue compact. The programme picker reuses the search matcher.
Administrator rows now include lazy thumbnails.

Workout, catalogue and programme thumbnails share encoded local WebP URLs, with
fallback to the original. Cloudinary originals remain unchanged. Offline
preparation uses the same encoding, avoiding the four legacy filenames with
spaces/commas that returned 404 when requested raw. Existing in-progress offline
snapshots can refresh media without changing revision pins, prescriptions, sets or
pending mutations. Completed snapshots remain intact. Existing cache names and
offline training data are retained; encoded URLs obtain their own valid cache
entries. No migration or reference-data update is required.
