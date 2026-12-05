# Bulk exercise ZIP imports

Admin → Exercise Library → **Bulk exercise import** validates a local ZIP, shows the entire catalogue proposal, records individual approvals, and publishes approved records one at a time. Opening or approving a package does not publish exercises or upload media. The ZIP and its large media files never pass through Next.js or Coolify.

## Package format and validation

A ZIP has `manifest.json` at its root and referenced images/videos under `media/`. See `src/lib/bulk-exercise-package.ts` for the versioned `vicgym-exercises-v1` schema. Each record includes an immutable source ID, source page, complete library definition, muscle/equipment slugs, and optional image/video paths with exact bytes and SHA-256. Existing updates include their existing exercise ID, slug and expected revision ID. Portable muscle/equipment slugs are resolved against the current database; existing exercise identities are never remapped by name.

The browser indexes the ZIP with zip.js and reads one media entry at a time. Before any signing or upload, it validates **every** referenced entry: CRC, byte length, SHA-256, image headers/dimensions and full image decoding, MP4 header and browser metadata decoding. Provider-side codec, audio and processed-output validation still occurs through the existing Cloudinary verification API. A file that decodes locally can still be rejected by Cloudinary; that item is recorded as failed and can be retried.

Limits: 512 MiB archive and expanded total, 2 MiB manifest, 500 exercises, 1,200 ZIP entries, 100 MB per video, 10 MB per image, 25 MP/8,192-pixel image edges. Absolute/traversal paths, symlinks, encrypted/executable entries, repeated ZIP paths, repeated source IDs/slugs, unreferenced files and contradictory media hashes are rejected. Extraction uses a bounded writable stream, not an unbounded whole-archive unzip. Images are then prepared by the existing browser image optimiser before Cloudinary upload. Modern Chrome/Safari with the required native image/video and decompression support are recommended; unsupported containers/codecs fail validation explicitly. Keep the original package for recovery.

The server revalidates the entire manifest against live muscles, equipment, exercise identities, current revision IDs and measurement conventions. Unknown classifications, slug conflicts, changed revisions and changed measurement conventions block that item. The ZIP can be previewed with blocked records, but those records cannot be approved. The before/current values and complete proposed definition are visible for each record. Duplicate suggestions use conservative name/token comparison, retaining equipment/variation words and requiring equivalent equipment requirements; they are suggestions, not automatic merges. Similar names within the package are also flagged. This does not establish biomechanical equivalence: the reviewed reconciliation remains the source of the initial Fitify matches.

## Approval, publication and recovery

1. Select the ZIP. Wait for full local validation and the server preview.
2. Review the definitions, current values, warnings and optional media previews. Select individual validated records or **Select all validated**, then **Approve selected**. Potential duplicates require a separate explicit acknowledgement for each record and are excluded from bulk selection.
3. Existing images/videos are preserved independently by default. Missing kinds are filled from the package. **Replace existing media with package media** opts a particular update into replacement. This checkbox is deliberately reset when reopening history; replacements must be selected again after a reload.
4. Choose **Import / retry approved exercises**. The browser processes one exercise at a time, uploads required media directly to Cloudinary, saves each verified asset checkpoint, then publishes the revision.
5. Pause at any time. Keep/reselect the same ZIP after reopening the page. Validation runs again; completed items are skipped and verified upload checkpoints are reused. Failed records remain approved and can be retried. Processing pauses after five consecutive failures.

PostgreSQL stores `BulkExerciseImport` (manifest/fingerprint/owner), `BulkExerciseImportItem` (preview, approval, staged assets, errors, publication attempts, result), and `BulkExerciseSource` (source identity → mapped exercise/latest revision and content fingerprint). No ZIP/media bytes or upload secrets are stored in these tables. History shows the most recent 30 packages belonging to the signed-in administrator. Reselecting an older package retrieves its checkpoint by fingerprint.

Publication reuses the normal exercise library publisher within **the same serializable transaction** as its import checkpoint and source ledger entry. A lost response cannot create a second exercise/revision on retry. Row/advisory locks and unique constraints protect concurrent retries and repacked packages containing the same source IDs. Already applied source content is skipped even in a differently named package or with renamed media paths. An updated package can publish a later revision only when it explicitly names the already mapped exercise ID and its expected current revision. A previously imported source can never silently create a second identity. Earlier batch results remain in history; the source ledger advances to the latest accepted content/revision. Routine editorial changes can also use the exercise editor. A changed live revision requires a refreshed reconciliation/package; the importer never silently rebases a previously approved update.

Staged media reuse the existing signed upload/verification endpoints, checksum/profile deduplication, random versioned IDs and single stored optimised CDN asset. Existing published assets and disabled historical rows remain intact. Media checkpoint references also protect pending import assets from orphan cleanup. There is no automatic garbage collection of import history or its staged assets; review abandoned imports before any future cleanup policy. Deleting Cloudinary assets manually breaks those references. Originals and this ZIP are useful backups.

An in-flight browser request can still finish at Cloudinary or PostgreSQL after cancellation/tab closure. Resume verifies/checks the existing provider intent and database item before transferring/publishing again. This is record-level recovery, not resumable chunks within one Cloudinary file transfer. A file whose transfer was interrupted may be sent again under the same non-overwriting upload ID. Keep the tab open and online for processing; no background worker or offline import queue is introduced.

## First Fitify package

Build/rebuild locally, without network or database access:

```sh
cd /Users/victorramirez/work/vicgym
fitify-catalogue/.venv/bin/python fitify-catalogue/scripts/build_import_package.py
```

Output: `fitify-catalogue/packages/fitify-approved-338-v1.zip` and its summary JSON. ZIP creation is deterministic, validates original video/image hashes and associations, reopens every ZIP entry, and checks CRCs/hashes. Local ZIP files are ignored by Git. Docker build context and Next.js standalone tracing exclude the entire independent `fitify-catalogue/` collection, so licensed originals/packages are never bundled into the application image. Source/reconciliation data and media are unchanged.

The first package contains **338 exercises: 27 existing updates, 311 new records, 338 thumbnails and 338 videos**. It occupies **44,385,495 bytes** (43,827,262 media bytes). ZIP SHA-256: `dfd7f046e65a69e534e17eb4e912f908d01cf20c66cfb71a12155b2e8e78aac9`.

Existing updates retain accepted defaults, nonempty instructions/guidance, measurement conventions and existing media by default. New guidance fills missing text. **33 new exercises are initially inactive**, respecting the reconciliation's unavailable-equipment gate; activating them later is an explicit library edit. Required equipment is retained. The package's thumbnail originals are 176×126 pixels; optimisation cannot add anatomical detail. The package is prepared for review, not imported into production.

276 original demonstrations are below five seconds. The shared Cloudinary verifier now accepts genuine short looping clips from **0.5 to 10.3 seconds** after processing, while preserving silent H.264, 1280×720 bounds and the 3 MB safety ceiling. The incoming transform still caps source duration at ten seconds and targets about 1.5 MB at ten seconds. Short originals are not artificially repeated, lengthened or stored as extra variants. Both existing Gemini MP4s and short Fitify loops use the same profile/deduplication path.

## Deployment, backups and rollback

This change is local and has not been deployed or imported. After review:

- Take and verify a PostgreSQL backup following `docs/catalogue-operations.md` and `docs/coolify-deployment.md`. Retain the original ZIP/media and Cloudinary assets; the database backup does not include provider bytes.
- Apply the additive `20261205120000_bulk_exercise_imports` migration through the established migration deployment mechanism. It creates three tables/indexes and staged-asset foreign keys; it does not alter existing exercise IDs, revisions, programmes, sessions or measurements. Generate Prisma Client during the build as usual.
- Runtime credentials remain `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`, server-only. No new infrastructure, local persistent media volume, upload preset, application ZIP endpoint or proxy file-size increase is needed. Existing CDN/CSP/service-worker rules support direct uploads, blob previews and network-only admin APIs; no broad CSP exception is added.
- Open the new admin route and preview the ZIP against the actual deployed catalogue. Start with a deliberately selected small batch only after approval. Monitor Cloudinary Console storage, transformations/video-processing credits, Admin API rate limits and delivery bandwidth before approving the remaining records. New upload intents avoid a redundant pre-transfer provider lookup; retries retain recovery verification. Provider rate-limit errors explicitly request pausing until the account limit resets. Sequential processing and deduplication limit load; a complete first import still consumes provider resources.
- Preserve the Phase 1 startup guard: never run an older container that reseeds the catalogue. Startup remains migration-only and contains no catalogue import.

For rollback, stop processing/pause the browser and roll back to the previous revision-capable Cloudinary build. Keep the additive tables and imported exercise/revision/media records; do not reset/reseed/drop them. Prior code ignores the import ledger and can still read the same catalogue/media schema. Staged assets remain recoverable and protected by the new foreign keys (older cleanup code may report an FK failure for them; leave cleanup disabled while rolled back). A forward fix is preferable. To undo an individual publication, use an explicit new exercise revision/archive after review; never delete historical revisions or restore an older database over newer workout data.

## Validation

```sh
npm run db:validate
npm run lint
npm run typecheck
npm test
npm run build

# Requires a disposable local database whose name ends in _test:
DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:PORT/vicgym_bulk_test' npm run verify:bulk-import
DATABASE_URL='postgresql://USER:PASSWORD@127.0.0.1:PORT/vicgym_bulk_test' npm run verify:library

# Local headless Chrome; blocks external requests and never uploads:
npm run verify:bulk-browser
```

Unit/component/route tests cover ZIP corruption/traversal, checksums/IDs, authorisation, same-origin/metadata limits, selection/approval, direct upload checkpoints/resume, duplicate acknowledgement and cleanup protection. The optional real-package test runs when the local ZIP exists and is skipped in clean checkouts without licensed media. The isolated PostgreSQL script tests a populated-schema upgrade, read-only preview, failed-publication rollback, immutable history, existing media/load semantics, retry idempotency and cross-package deduplication. If the saved production export and ZIP exist, it additionally previews all 338 records against a **local fixture** of that export, with no catalogue import or production connection. Browser verification decodes every actual thumbnail and MP4 under the production-equivalent CSP. Live Cloudinary account processing and a real-device end-to-end import remain deployment acceptance checks; none are executed automatically by tests.

### Completed local verification

- Prisma validation, ESLint and TypeScript passed.
- All **355 automated tests in 79 files** passed, including the real 338-record ZIP test.
- Isolated PostgreSQL regressions passed: populated additive upgrade, concurrent retries, immutable historical snapshots/measurements/media, persisted media checkpoints, repeated/repacked content, and explicitly pinned later source updates.
- The full server preview against the saved catalogue-export fixture found **27 existing updates, 311 new exercises, 0 potential duplicates and 0 blocked records**. Production may have changed since that export; deployed preview always validates again against its live database.
- Chrome validated all **676** actual media files, including full image decoding and MP4 metadata decoding, with external requests blocked and the production-equivalent CSP. No CSP relaxation was needed: browser manifest parsing disables Zod's optional eval-based fast path.
- Production build and standalone preparation passed. The independent Fitify collection is excluded from the standalone output. Vitest now excludes generated `.next/` files, preventing the standalone copies of test sources from being run as a second test suite after a build.
- No live Cloudinary uploads, production migrations, production catalogue imports, commits, pushes or deployments were executed.

Implementation entry points: `src/components/bulk-exercise-importer.tsx`, `src/app/admin/library/imports/page.tsx`, `src/app/api/admin/library/imports/route.ts`, `src/lib/bulk-exercise-package.ts`, `src/lib/bulk-exercise-zip.ts`, `src/lib/bulk-package-video.ts`, `src/server/bulk-exercise-import.ts`. The existing library publisher is shared transactionally; Cloudinary upload/recovery and cleanup are extended rather than replaced. Schema/client, additive migration, automated tests, local verification scripts, tracing/Docker exclusions and this operational documentation accompany those entry points.
