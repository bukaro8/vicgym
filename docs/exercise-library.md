# Phase 3 exercise library with Cloudinary

## Catalogue and revision workflow

Admin → Exercise Library provides search and filters for muscle/group, required equipment, status and missing illustrations/videos. Create, edit, duplicate, archive and reactivate through a draft, server-validated preview and explicit publication. Text drafts remain browser component state. Uploading and processing does not publish or replace current media.

PostgreSQL remains authoritative for identities, slugs, revision snapshots and media associations. Publication updates the current projection, muscle/equipment joins and image/video choices atomically with an immutable exercise revision. Existing programme and performed revision pins remain intact. Published load/rep conventions require duplication because older offline catalogues may reference an exercise before it has any server logs.

An illustration and MP4 can be replaced or removed independently. Old media associations are disabled, not deleted, and historical bytes/references are retained. Optional YouTube tutorial links are validated and normalised. No account credentials, AI generation or programme builder are added to the user flow.

## Signed direct uploads

The official Cloudinary Node SDK runs exclusively on the server. Configure these runtime secrets in Coolify:

- CLOUDINARY_CLOUD_NAME
- CLOUDINARY_API_KEY
- CLOUDINARY_API_SECRET

Never use NEXT_PUBLIC_ for these variables and never paste the secret into a browser setting, client source, logs or repository. The signing response necessarily contains the public cloud name/API key, timestamp and signature; it never contains the API secret. Other application functions continue working when Cloudinary credentials are absent, while uploads show a configuration error.

The browser first preprocesses/checks the file and computes a SHA-256 fingerprint. An authenticated same-origin JSON request creates or reuses a PostgreSQL CatalogueUpload intent scoped by owner, media kind and fingerprint/profile version. The server selects a random public ID, fixed transformation policy, format, context and overwrite=false, then signs those parameters. The browser sends the bytes by XHR directly to api.cloudinary.com, with progress, cancellation and retry. Neither Next.js nor the Coolify proxy receives the large file.

After Cloudinary responds, a small server request retrieves authenticated provider metadata through the SDK Admin API. It verifies public ID, context nonce, kind, format, dimensions, size, video codec/audio/duration and version. Client-supplied delivery URLs or metadata are never accepted as proof. Only then does it create/reuse a CatalogueAsset and return a canonical versioned CDN URL. Repeated verification is idempotent and publication requires asset ownership. Sign/verify endpoints require an authenticated administrator and matching Origin.

Verification requests `media_metadata: true`. For videos, duration comes from `duration` (or `video_metadata.duration`), codec from `video_metadata.video.codec` (or the root `codec`), and audio from `video_metadata.audio`. An explicit empty audio object confirms a silent clip; missing audio metadata is rejected. This follows the actual Admin API response structure, which differs from the upload response. Previously staged assets and upload IDs remain reusable after verifier fixes; no re-upload or checkpoint reset is needed.

Cloudinary's synchronous incoming processing keeps transfer progress accurate and then shows an indeterminate processing/verification state. No fabricated percentage is shown for provider encoding. Interrupted uploads are recovered by verifying the same public ID before retrying transfer. A concurrent duplicate upload cannot overwrite that ID. Cancellation aborts the browser request; provider processing may still finish, so an upload intent is retained for recovery or cleanup. A rejection or incomplete processing leaves the current exercise media untouched.

## Large image handling

Accepted originals are static PNG, JPEG and WebP, up to 50 MiB. The browser inspects at most 1 MiB of headers before raster decoding, rejects dimensions above 25 million pixels or an edge above 16384, and applies a lower 12 MP ceiling on devices reporting at most 2 GB memory. The browser may still run out of memory or terminate a tab; this cannot be fully prevented by JavaScript, so mobile users may need a resized source or desktop browser.

createImageBitmap handles orientation. A bounded canvas resizes the oriented image to at most 1280 pixels on the longest side without cropping or stretching. It converts to sRGB WebP at quality 0.90, 0.84 or 0.78, aiming for 100–300 KB. It applies no anatomical changes, colour enhancement, sharpening or generative processing. A quality floor takes precedence over the byte target for noisy/detailed originals. Outputs must remain below 10,000,000 bytes and at most 1280×1280, satisfying the requested 10 MB/25 MP upload limits before transfer. The canvas and bitmap are released after processing. Corrupt, unsupported, oversized and excessive-dimension inputs produce actionable errors.

Cloudinary receives only the preprocessed image, not the 25–50 MB original. A fixed incoming limit/quality transformation stores the optimised WebP. Delivery uses that single stored file, including thumbnails, rather than generating AVIF/WebP/width combinations on demand. This avoids duplicate originals and unnecessary transformation/bandwidth costs for this small catalogue.

## Gemini MP4 handling

The browser accepts MP4 originals up to 100,000,000 bytes and checks the MP4 container header. Cloudinary performs actual decoding/validation. Incoming processing trims from the beginning to at most ten seconds, removes audio, encodes H.264 MP4 and limits dimensions to 1280×720 while preserving aspect ratio. A 1200 kbit/s video bitrate targets approximately 1.5 MB for ten seconds plus container overhead. Sources up to ten seconds keep their duration. Short looping demonstrations (including Fitify clips) are accepted from 0.5 seconds. Stored results must be silent H.264, 0.5–10.3 seconds, within the resolution cap and below a 3 MB safety ceiling. The 2 MB target is practical, not an absolute guarantee.

The optimised clip becomes the stored Cloudinary original. The large Gemini source is not retained alongside it. The canonical versioned URL serves the reusable processed MP4 directly through the CDN; playback does not request repeated transformations. Retain source originals separately if future editing is needed. No live Gemini clip was supplied for account-level validation in this environment.

## Delivery, playback and offline images

The Image/Video viewer remains inline and defaults to the illustration. Explicit video selection plays muted, loops and uses playsInline; native controls remain available. Collapse, leaving the viewport, page hiding or offline status pauses/unmounts playback. Autoplay preference is device-local and disabled initially. Reduced-motion preferences suppress autoplay. Failure restores the illustration.

Next.js CSP permits the Cloudinary image/video CDN and direct upload API. Image remotePatterns permits res.cloudinary.com. Existing local assets, /media URLs and ExerciseDB demonstration URLs retain their delivery paths. The image component recognises Cloudinary URLs and does not append local derivative filenames.

The service worker caches only the expected versioned VicGym Cloudinary image URLs with CORS responses. Offline preparation fetches just that one optimised image URL, with credentials omitted. Legacy local images retain their existing derivative preparation. Videos are network-only and excluded from preparation. No external video is downloaded merely because a card or page renders an image. Existing IndexedDB namespaces, mutation formats, programme history and offline image fallbacks are preserved.

CDN exercise URLs are public catalogue content, not private athlete photographs. A signed upload authenticates who may create content; it is distinct from authenticated/private delivery.

## Migration and Coolify configuration

This work refactors the existing uncommitted Phase 3 migration; Phase 1/2 migration files are unchanged. The additive Phase 3 migration creates CatalogueAsset/CatalogueUpload metadata, adds disabled=false to existing ExerciseMedia and extends future revision snapshots with media/tutorial/status. Existing records, local files, URLs and immutable snapshots are preserved. Run the normal reviewed migrate-deploy flow after approval; no reseeding is needed.

Set the three runtime Cloudinary variables as Coolify secrets. No mandatory persistent local media mount, FFmpeg binary, large-request proxy limit or encoding timeout is required for new uploads. Normal small JSON API requests are all Coolify receives. Existing local public assets stay bundled in the image. If a previous local-upload installation actually exists, keep its EXERCISE_MEDIA_ROOT volume mounted until those specific URLs have been explicitly migrated; the read-only compatibility route remains. Do not remove old files merely because new uploads use Cloudinary.

Set the Cloudinary product environment to accept signed uploads; an unsigned preset is not needed. Check the current limits in that account rather than relying solely on the marketing plan name. Consider Strict Transformations to limit unexpected on-demand derivative creation. Incoming policies here are fixed by the server and do not require a named upload preset.

Before deployment, back up PostgreSQL and preserve legacy bundled/uploaded media. PostgreSQL stores public IDs, provider asset IDs, versions and URLs but is not a backup of Cloudinary bytes. Retain original sources and plan/export important processed assets according to available Cloudinary account features. Rehearse restoration with the same product environment or a deliberate URL migration.

After review, stage the image with runtime credentials and verify a normal image, 25–50 MB original, Gemini clip, cancellation/retry, independent replacement, both coaching workflows, offline image preparation and redeployment without a media volume. Refresh the service worker so the new CDN policy is active. Old clients with cached local images can finish and sync normally; reprepare a workout online to cache newly introduced CDN images.

Rollback should use a Phase 3-compatible image that understands disabled media and Cloudinary URLs. Keep the additive tables, historical references and credentials. A Phase 2 image can read old catalogue content but ignores disabled-media semantics and may construct invalid derivative URLs for CDN assets. Prefer a forward fix. Never use a pre-Phase 1 reseeding entrypoint or restore an old database over newer workouts without reconciliation.

## Free-plan controls and orphan cleanup

One optimised stored asset per upload, a fingerprint/profile cache, immutable IDs, overwrite=false and versioned URLs reduce duplication. No paid analysis/add-ons, AI calls, eager variant matrix or per-play transformations are used. Image bytes are reduced before transfer; clips are bounded to ten seconds and network-only. Small authenticated metadata verifications use the Admin API, so retries are bounded; inspect that account's current API rate limit.

Inspect Cloudinary Console usage for credits, storage, transformations, video processing and image/video delivery bandwidth. Check trends after catalogue imports/replacements, configure any account usage alerts, and investigate unexpected public traffic. Free storage and historical retention are a trade-off: previously published media is deliberately retained, even after replacement, so monitor it rather than automatically deleting historical references.

Explicit maintenance is available through:

    npm run media:cleanup

This is a dry-run listing at most fifty eligible intents. After reviewing it, an operator can run:

    npm run media:cleanup -- --apply

Never run deletion casually against production. Pending uploads must be idle for two hours (beyond the upload signature window); verified but never-published staged assets must be idle for seven days. A refreshed signing request updates the intent timestamp. Any exercise-media association, including disabled rows, protects an asset from deletion. Publication and cleanup lock the staged asset to prevent a race. Only the application's random vicgym/v1 IDs are eligible. Failed provider/database cleanup can require a retry; current published replacements are protected. There is no scheduler or new worker infrastructure.

## Validation and limitations

Unit/component tests cover signatures without secret exposure, admin access, fixed policies, ownership, forged metadata, codec/audio/duration/size rejection, interrupted/corrupt/cancelled transfers, retry recovery, offline CDN allowlisting and existing library/revision behaviour. verify:library exercises the actual PostgreSQL library workflow with SDK metadata fixtures and no live Cloudinary calls. verify:browser-images uses an installed Chrome browser (override CHROME_EXECUTABLE) to process actual generated image files.

Local Chrome results included 12.6 MB → 867 KB, 28.4 MB → 603 KB and 50.0 MB → 583 KB for deliberately high-noise rasters. All outputs were at most 1280 pixels long and below the upload limit. Normal PNG/JPEG/WebP, excessive dimensions, corrupt files and a source over 50 MiB were also checked. Noise fixtures exceed the 300 KB target at the chosen quality floor. The remaining account-level checks require the runtime Cloudinary credentials and representative Gemini MP4s. Those credentials were not present locally, and no account was modified during validation.

Official implementation references:
- [Official Node SDK](https://cloudinary.com/documentation/node_integration)
- [Direct browser uploads](https://cloudinary.com/documentation/client_side_uploading)
- [Upload signatures](https://cloudinary.com/documentation/signatures)
- [Incoming transformations](https://cloudinary.com/documentation/upload_parameters)
- [Plan limits](https://cloudinary.com/pricing/compare-plans)

Final local checks passed: Prisma validation, ESLint, TypeScript, 324 tests, PostgreSQL library/revision/migration/offline completion regressions, and the production build with Webpack. The build retains the existing Serwist/Browserslist warning. Browser validation used real Chrome and generated originals, while Cloudinary verification/transcoding responses used SDK fixtures because account credentials were absent. No real Cloudinary account upload or Gemini-specific transcoding was executed, and production data was not accessed.

## Bulk catalogue packages

The library also provides ZIP package preview, selective approval, direct uploads and resumable revision publication. See [Bulk exercise imports](bulk-exercise-import.md) for package format, history, safety, deployment and the prepared Fitify package.

## Catalogue management at scale

The library renders a compact responsive list with 25/50/100 rows per page. Search includes alternative names and slugs; filters cover muscle/group, equipment, import source, status and available/missing media. Sorting and filters persist locally per administrator. For this deployment the catalogue metadata is loaded once and pagination/filtering runs in the browser; only visible rows render. There is no new search service. Server pagination would be a later step for substantially larger catalogues. Local analysis/backup folders and the licensed Fitify collection are excluded from Docker and standalone tracing.

Selection spans pages. Select all matching results captures the current matching identities; changing filters clears selection. Archive, reactivate and permanent removal require a server-generated preview and explicit acknowledgement. The server stores the actor, input, reference counts and revision state in CatalogueOperation. Confirmation expires after 30 minutes, rejects changed definitions/references, and reuses an applied result on retry. Row locks and serializable transactions protect application writes. Protected entries are skipped and reported; eligible changes commit atomically. Administrative operations never run during startup or deployment.

Permanent catalogue removal is blocked by any programme-version slot, performed exercise or incoming merge redirect. Unpublished, unreferenced records can be physically deleted. Published-but-unused records are permanently hidden/inactive with a retained tombstone, immutable revisions and media references: they cannot be reactivated through the library. This is catalogue removal, not erasure of audit/offline data or automatic Cloudinary asset deletion. Already prepared offline work can still replay its original identity and revision. These retention semantics preserve pending mutations and prevent slug/ID reuse.

Alternative names, explicit movement patterns and variation tags are database metadata editable in the existing revision editor. New revisions include them; old revision snapshots are not backfilled or rewritten. Initial coaching and weekly review guidance includes alternative names automatically. Required-equipment availability remains an independent gate.

### Duplicate review and merge

Review potential duplicates computes suggestions from names/aliases, primary equipment classes, required equipment, inferred or explicit movement/variation, measurement conventions and available upload checksums. Shared media alone is low-confidence evidence. Legacy media without stored checksums still participates in name/movement comparisons; no remote downloads or transformations are needed. Explicit variants such as wrist grip, push-up modifiers, stance and unilateral setup are retained. Suggestions are grouped by confidence and paginated; an administrator can also select any two catalogue entries for comparison. Media viewers mount only when a comparison is expanded.

Dismissal requires a reason and is tied to both current revision states and media evidence. Publishing a changed definition makes the pair eligible for review again. Dismissals can be restored. No suggestions are automatically dismissed or merged.

A merge requires an active preferred identity and matching measurement type, load-tracking type, load-entry mode, repetition convention and volume multiplier. It cannot convert loads or duration targets. The administrator chooses retained aliases and which donor fields to copy: name, guidance, defaults, classifications, equipment, tutorial, movement tags and image/video independently. Existing preferred media is retained unless explicitly selected for replacement; old media rows and bytes remain. The target and archived sources receive new revisions. Redirects are flattened when a previously preferred identity is later merged, and targets cannot be permanently removed while redirects point at them.

Existing programme versions, exercise slots, performed records and measurement/revision pins stay on their original identities. Existing programmes can continue starting workouts using those pins. Future catalogue choices show the preferred active identity; new programme imports resolve old merged slugs to it and reject duplicate preferred IDs within a day. Already prepared/offline work deliberately retains its original pin. Historical statistics remain separate rather than being retrospectively combined or reclassified. Bulk-import receipts keep original source identities; updates to a merged identity should be made on its preferred exercise in the editor. There is no automatic unmerge UI; the confirmation shows the preferred identity, donor, retained aliases and protected historical references.

### Production analysis and operations

A read-only catalogue export on 2026-12-05 contained 361 exercises (328 active), with checksum evidence available for 327 identities. The conservative detector found 0 high-, 2 medium- and 13 low-confidence pairs. These are review candidates, not established duplicates. The on-demand production screen always analyses the currently deployed database, so counts can change after editorial work. Neither the analysis nor deployment executes cleanup.

The repeatable local analysis command is `npm run catalogue:analyse-duplicates -- CATALOGUE_JSON ASSET_CHECKSUM_JSON OUTPUT_JSON`; it reads files only. The previously collected Fitify data and ZIP are not modified. Analysis exports/results stay in ignored .local/catalogue-management.

Migration 20261205150000_catalogue_management adds aliases, movement tags, deletion/merge markers, the restricted self-reference, operation audit and versioned dismissals. It adds guards against reactivating retired identities and self-merges, and extends only future revision snapshots. It does not merge, archive, delete or reclassify any existing exercise or rewrite workouts. Back up PostgreSQL and rehearse restoration before deploying through the existing migration-only entrypoint. Do not reseed. No new runtime secrets, storage volumes or infrastructure are required.

Rollback should retain the additive schema and all revisions/media. Prefer a forward fix once administrative operations have been used. A previous revision-capable image can still read historical data, but lacks merge/deletion UI awareness and slug redirects; it may display tombstones as archived. Database guards prevent retired identities being reactivated. Never restore a pre-deployment database over newer workouts or start a pre-Phase-1 reseeding container. Removal and merge remain administrator actions after deployment.

`npm run verify:catalogue-management` requires an isolated local database ending in _test. It verifies a populated upgrade, protected removal, tombstone/offline pins, physical deletion before publication, archive/reactivation, stale confirmation, merge metadata/media, unchanged historical classifications/load records, future slug redirection, idempotency and dismissal invalidation. It runs in CI alongside the existing library/importer tests; no production operations or live Cloudinary uploads occur during tests.
