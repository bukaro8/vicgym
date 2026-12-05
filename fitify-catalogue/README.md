# Fitify catalogue collection

This directory is an independent research/import-preparation workspace. It does not modify VicGym application code or connect to PostgreSQL.

## Files

- `scripts/collect_fitify.py` — reusable collector with a live Rich terminal dashboard.
- `data/exercises.json` — source information, normalized VicGym hints and explicit missing fields.
- `data/catalogue-mapping.json` — existing matches, new candidates, possible duplicates and review items.
- `videos/` — reserved for original MP4 files after inventory approval.
- `collection-report.md` — run totals, matches, missing information and remaining review.

## Run

Python 3.11 or later is required for the pinned image-validation dependency. The terminal dashboard uses Rich 15.0.0. The inventory-only default follows Fitify `robots.txt`, uses a descriptive user agent, retries transient failures, pauses between requests and checks remote video sizes with HEAD requests. It does not download video bodies.

```sh
cd /Users/victorramirez/work/vicgym
python3 -m venv fitify-catalogue/.venv
source fitify-catalogue/.venv/bin/activate
python -m pip install -r fitify-catalogue/requirements.txt
python3 fitify-catalogue/scripts/collect_fitify.py --rate-seconds 1.2
```

This completes the index/detail pass, writes the filtered inventory and mapping JSON, produces `collection-report.md`, and checks video sizes with HEAD requests only. If interrupted, rerun the same command to resume from its hidden detail checkpoint. Use `--refresh-inventory` to deliberately discard that checkpoint and refetch the source pages.

The default comparison uses checked-in VicGym seed definitions. For matching runtime admin-created exercises too, pass `--vicgym-catalogue-json /path/to/exercises.json`; the file may be a JSON array or `{ "exercises": [...] }`, with records containing `id`, `slug`, `name`, and optionally `repMode`, `loadEntryMode`, `loadTrackingType`, and `loadMultiplier`. The collector never connects to the database. Existing IDs and conventions in a supplied export are included in mapping results and are not rewritten.

Use `--limit-details N` only for a partial development smoke run. Do not treat its output as the complete inventory.

After the inventory is reviewed and explicitly approved, original video downloads can be resumed or started with:

```sh
python3 fitify-catalogue/scripts/collect_fitify.py --download-videos --rate-seconds 1.2
```

If starting a new Terminal session, reactivate the environment before running the second command:

```sh
source fitify-catalogue/.venv/bin/activate
```

This second command requires a completed, non-partial `data/exercises.json`; it reuses that inventory and does not fetch the catalogue detail pages again.

Install `ffprobe` from FFmpeg (`brew install ffmpeg`) if you want duration and frame dimensions extracted after download. Without it, checksums and byte sizes are still recorded and the missing media metadata is marked.

Downloads use `<fitify-slug>.mp4`, `.part` files, HTTP Range where supported, retries, SHA-256 checksums, duplicate detection and `ffprobe` metadata when `ffprobe` is installed. A completed file is skipped on later runs. Download behavior remains separate from the default inventory operation.

Some media hosts do not publish a `robots.txt` file and return HTTP 404 for that path. The collector treats that specific response as no published robots rules, while continuing to enforce any rules that are available and failing closed on other robots errors. Video failures show the HTTP status, URL and error in the dashboard. Five consecutive failures pause the run; rerun the same video command to resume.

## Normalization notes

The catalogue index exposes Fitify exercise IDs, slugs, tool labels and per-muscle activation scores. The script maps the highest score(s) to primary muscles and lower scores to secondary muscles. Any muscle without an existing VicGym classification is retained in source form and marked for review.

VicGym hints preserve its conventions: dumbbells use kilogram tracking and `PER_DUMBBELL`; barbells/plates use kilogram and `TOTAL_LOAD`; bodyweight uses the `BODYWEIGHT` tracking/entry pair. Repetitions default to total unless the exercise name clearly signals unilateral work. Rep targets, rest periods and volume multiplier `1.0` are recommendations for review, not Fitify source data.

Only bodyweight, dumbbell and barbell index groups are unambiguously allowed. Fitify's `gym_and_other` tool label does not identify a specific implement, so bench/plate candidates remain review items unless their detail page resolves equipment. Any category outside the permitted list is excluded. Prohibited equipment terms in the exercise's own name, description or instructions also exclude it.

The script reads VicGym's checked-in exercise seed definitions to compare slugs and names. It never changes the catalogue or imports anything. Fitify content and videos must be used under the commercial licence and applicable site terms.

## Final production-based reconciliation

The comparison baseline is `data/production-catalogue.json`, exported in an explicitly read-only repeatable-read transaction. It contains exercise IDs/current revision IDs, muscles, equipment, current media, measurement conventions and capability metadata. No seed files are read by the final reconciler.

To regenerate the local reconciliation without accessing production:

```sh
cd /Users/victorramirez/work/vicgym
python3 fitify-catalogue/scripts/reconcile_fitify.py
python3 fitify-catalogue/scripts/validate_reconciliation.py
```

To deliberately refresh the production catalogue export using the existing authorised SSH configuration:

```sh
python3 fitify-catalogue/scripts/export_production_catalogue.py
```

The exporter executes only `scripts/export_production_catalogue.sql`, whose transaction is explicitly `READ ONLY`. It exports no users, workouts, auth sessions or credentials. SSH and database-container arguments can be supplied if the operator's deployment target changes. Refresh the export again before a future importer checks current revision IDs.

Outputs:

- `data/reconciled-exercises.json` — classifications, production identities, proposed editorial fields, real muscle/equipment IDs, units, active-publication gates and preserved source/media evidence.
- `data/reconciled-mapping.json` — exact production baseline, existing matches, related legacy identities, duplicate references and staged-media policy.
- `data/reconciliation-media-observations.json` — sampled setup-frame observations, with explicit limits on visual verification.
- `data/proposed-catalogue-extensions.json` — confirms the deployed capabilities now cover ready records; no further schema extensions are proposed.
- `reconciliation-report.md` — full counts, decisions, exclusions and genuine review queue.

Muscle, equipment and duration proposals use deployed capabilities. Existing exercise identities, default targets/rest and all load/count conventions are preserved. A timed equivalent of the legacy repetition Plank receives a new identity proposal. New equipment availability is a separate activation gate; no reference row is enabled by this process. Existing media are retained; Fitify assets remain staged alternatives.

Every source video/thumbnail URL, filename, local path and checksum remains associated with its original Fitify ID. Duplicate metadata may be filled from a same-URL/same-path canonical record, with original metadata retained separately. No media is downloaded, uploaded or renamed. Original exercises.json, catalogue-mapping.json and collection-report.md remain unchanged.

The old collector's seed-based mapping is retained as collection provenance only. Final reconciliation outputs are review documents, **not** application import payloads. No production writes or Fitify imports are performed by the reconciliation.

## Approved thumbnail download

Download thumbnails for the 338 records classified as Existing exercise update or New exercise ready for import. This mode reads the reviewed reconciliation and never refetches inventory pages or changes original collection data.

```sh
cd /Users/victorramirez/work/vicgym
source fitify-catalogue/.venv/bin/activate
python -m pip install -r fitify-catalogue/requirements.txt
python fitify-catalogue/scripts/collect_fitify.py --download-thumbnails --rate-seconds 0.8
```

Rerun the same command after interruption. Completed images are decoded and checksum-validated before skipping. Partial files resume using HTTP Range with a matching ETag or Last-Modified validator; a server returning a full response replaces partial bytes. The collector writes an atomic checkpoint after each image, retries failures using the existing backoff and pauses after five consecutive failures.

The Rich dashboard displays Thumbnails, per-equipment progress, transfer speed/size, elapsed time, ETA and recent HTTP errors. Video and thumbnail download modes are mutually exclusive.

Local outputs:

- `thumbnails/<source-slug>--<fitify-id>.jpg` — original validated image bytes; IDs prevent duplicate slug collisions.
- `data/thumbnail-downloads.json` — all approved identity/video/thumbnail associations, image format/dimensions/bytes/SHA-256, failures, storage totals and run history.
- `data/.thumbnail-progress.json` — durable resume checkpoint.
- `thumbnail-collection-report.md` — download counts, local storage totals and failures.

Pillow verifies image structure and fully decodes pixels. Static JPEG/PNG/WebP thumbnails are limited to 10 MiB, 25 megapixels and 8,192 pixels on either side. No images are resized, re-encoded or uploaded. Existing video and reconciliation files are unchanged. The manifest refuses to reuse a checkpoint if the approved identities or their source/video associations change.

Local downloader regression checks (no network):

```sh
fitify-catalogue/.venv/bin/python -m unittest discover -s fitify-catalogue/scripts -p 'test_thumbnail_collection.py' -v
```

After collection, validate all 338 thumbnail/video associations and on-disk image checksums:

```sh
python fitify-catalogue/scripts/validate_thumbnail_manifest.py
```

The report distinguishes thumbnail bytes, approved videos plus thumbnails, and all collected videos plus thumbnails. Partial image bytes are reported separately. The manifest retains per-run download/skip/failure counts, so a verification-only restart does not erase the original collection totals.

## Reviewed VicGym import package

Build the local ZIP from the 338 approved records and validated videos/thumbnails (no uploads or database writes):

```sh
fitify-catalogue/.venv/bin/python fitify-catalogue/scripts/build_import_package.py
```

Output: `packages/fitify-approved-338-v1.zip` and summary JSON. The builder verifies original file hashes, association integrity and every archived entry. See `../docs/bulk-exercise-import.md` for the admin preview/approval workflow. Keep this licensed media package local; ZIP files are ignored by Git.
