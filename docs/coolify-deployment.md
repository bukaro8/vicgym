> V2 Phase 1 operations, backups, fresh installation and safe rollback are documented in [catalogue operations](catalogue-operations.md). Follow the upgrade procedure before deployment.

# Deploying VicGym with Coolify and Resend

VicGym authenticates each user with an expiring, single-use email magic link sent through Resend. After verification it uses an HTTP-only server session cookie. The old Coolify/Traefik HTTP Basic Authentication layer is no longer the application's authentication system and should normally be disabled to avoid presenting users with two login gates.

## Resend setup

1. In Resend, add a sending domain or dedicated subdomain, for example `auth.example.com`.
2. Add every DNS record Resend supplies, including SPF and DKIM, at the authoritative DNS provider and wait for the domain to show as verified.
3. Create a Resend API key. Restrict it to sending access and the VicGym sending domain when that option is available.
4. Choose a sender on that verified domain, for example `VicGym <login@auth.example.com>`.
5. Do not put the API key in source control, Docker build arguments, browser variables, or logs.

Resend API reference: [Send email](https://resend.com/docs/api-reference/emails/send-email) and [Domains](https://resend.com/docs/dashboard/domains/introduction).

## Coolify application

1. Create a standard application from this repository and select the included `Dockerfile` build pack.
2. Leave the custom start command empty. The image entrypoint applies migrations and starts `node .next/standalone/server.js`.
3. Route the application domain to container port `3000` through Coolify/Traefik.
4. Enable HTTPS and redirect HTTP to HTTPS.
5. Do not publish or forward port `3000` directly on the host.
6. Disable Coolify HTTP Basic Authentication unless two independent login prompts are deliberate.
7. Set the health-check path to `/api/health`. HTTP `200` means the app can reach PostgreSQL; `503` means the process is running but the database is unavailable or invalid.

## PostgreSQL and environment

Create PostgreSQL on Coolify's private network and do not expose its port publicly. Configure these application variables:

```dotenv
DATABASE_URL=postgresql://user:strong-password@internal-postgres-host:5432/vicgym
APP_ORIGIN=https://gym.example.com
APP_TIMEZONE=Europe/London
RESEND_API_KEY=re_your_server_side_key
RESEND_FROM_EMAIL=VicGym <login@auth.example.com>
AUTH_ALLOWED_EMAILS=first@example.com,second@example.com
```

- `DATABASE_URL` is required for every process.
- `APP_ORIGIN` must exactly match the browser-facing origin, including `https://`, with no path, query, fragment, or trailing slash. It is used in emailed links and same-origin mutation validation.
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL` are required when a user requests a login link.
- `AUTH_ALLOWED_EMAILS` is optional. When empty, any deliverable email can create an account. For a private few-user deployment, set the comma-separated allowlist.
- `APP_TIMEZONE` defaults to `Europe/London`.

Mark database and Resend credentials as secrets. Preserve the proxy's `Host`, `X-Forwarded-Host`, and `X-Forwarded-Proto` headers. Do not add permissive CORS headers.

## Authentication lifecycle

The login endpoint normalizes the submitted email and returns a generic confirmation whether or not it is allowlisted or currently rate-limited. For an allowed email, VicGym stores only a SHA-256 hash of a random login token and sends the raw token through Resend. The token expires after 15 minutes, its database update is conditional to make it single-use under concurrent requests, and each email has a one-minute request cooldown.

Following a valid link creates the user on first login, creates that user's settings, creates a separate hashed 30-day session, and sets the raw session token in an HTTP-only, `SameSite=Lax`, secure cookie. Logout deletes that session and expires the cookie. Additional users are created the same way; add their addresses to `AUTH_ALLOWED_EMAILS` first when the allowlist is enabled.

## Multi-user migration and reset

Migration `20260908193000_multi_user_magic_link_auth` intentionally discards the old single-owner personal programme/workout/settings/sync data. It leaves `Equipment`, `Exercise`, `Muscle`, `ExerciseMuscle`, and `ExerciseMedia` intact. For that historical transition, startup runs schema migrations. Catalogue installation and administrator bootstrap are explicit operator commands; see [catalogue operations](catalogue-operations.md).

For a fresh installation, apply migrations and run `npm run catalogue:install` explicitly. For an existing installation, follow the backup, upgrade and rollback procedure in [catalogue operations](catalogue-operations.md). Never reset a database to upgrade to V2.

## Startup and standalone runtime

`docker-entrypoint.sh` runs `prisma migrate deploy` before launching the standalone Next.js server. A migration failure prevents startup. Catalogue imports and administrator bootstrap run explicitly; see [catalogue operations](catalogue-operations.md).

The build's post-build step removes environment files and non-runtime root entries from `.next/standalone`, then copies `public` and `.next/static` into it, so PWA icons, exercise media, styles, and JavaScript are available to the minimal runtime. Do not configure `next start`; leave Coolify's start command blank so the Docker command remains:

```text
node .next/standalone/server.js
```

## First deployment check

1. Confirm startup logs show all migrations applied; on a fresh installation, explicitly run `npm run catalogue:install` before onboarding.
2. Open `/api/health` and confirm HTTP `200`.
3. Open `/login` in a private browser window.
4. Request a link for an allowlisted email and confirm it appears in the Resend dashboard.
5. Follow it within 15 minutes and confirm Home opens.
6. Sign out under **More**, then confirm protected pages redirect to `/login`.
7. Sign in as a second allowed test user and confirm it starts without the first user's programme/history.
8. Configure scheduled PostgreSQL backups and test a restoration before relying on the deployment.

Offline workout data is stored in a separate IndexedDB database per authenticated user. Signing out does not delete pending local data, allowing the same account to resume and synchronize later; another account cannot open or replay that namespace. API responses containing authenticated data remain network-only in the service worker.

## Exercise Library media storage

Phase 3 uploads go directly to Cloudinary. Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET as runtime server secrets. New uploads need no local volume or large proxy body limit. Preserve any existing legacy-upload volume for its old URLs. See [library deployment and rollback](exercise-library.md).

## Visual programme builder

See [Visual programme builder](visual-programme-builder.md) for migration `20261205170000_visual_programme_builder`, backup and restore rehearsal, additive rollback compatibility and acceptance tests. Startup remains migration-only. No new environment variables, media storage or catalogue reseeding are required.

## Phase 6.1 — unified AI coaching

Apply `20261205190000_unified_coaching_profile` through normal migration-only startup after a verified host-local backup and isolated restore/migration rehearsal. This adds profile columns only and does not reseed, infer personal answers or change assignments/workouts. No environment variables change. See [unified AI coaching](unified-ai-coaching.md) for profile administration, duration evidence limits, compatibility and rollback. Retain the additive columns on application rollback; older code will not enforce the new coaching restrictions.


### Runtime media and artifact verification

The read-only `/media/uploads/[filename]` compatibility route remains for older
local-upload installations and offline references. Its strict filename validation
and authenticated access checks remain. Files under `EXERCISE_MEDIA_ROOT` are
runtime-mounted storage and are explicitly excluded from Turbopack tracing.
Cloudinary delivery and bundled public exercise images use their existing paths.

Standalone packaging retains only `server.js`, `package.json`, `node_modules`,
`.next`, `public` and traced `src` runtime dependencies. Environment files, local
media, documentation and development material are excluded. Runtime credentials
must be injected by Coolify. Verify packaging with
`npm test -- scripts/prepare-standalone.test.mjs` and inspect the production build
for tracing warnings before deployment. No database migration or media backfill is
needed.

## Intelligent training and progression

Create a verified host-local PostgreSQL backup before the first deployment.
Use the existing migration-only entrypoint to apply
`20261218160000_training_progression` and any earlier pending migrations in
order. The migration adds member settings, nullable set observations, nullable
versioned prescriptions and a coaching usage ledger. Existing workouts require
no rewrite or backfill. Keep the schema on application rollback. The older
application ignores the additional fields, so keep a compatible release available
if member-approved per-set targets are already in use. Disable AI independently
by removing its API key from the runtime environment.

The deterministic features work without an API key. To enable optional coaching,
set the server-only `OPENAI_API_KEY` in Coolify. `OPENAI_TRAINING_MODEL` defaults
to `gpt-6-luna` and also accepts `gpt-6.2-sol`. Use a dedicated OpenAI project so
the application usage is easy to reconcile with billing. Member consent is off
by default, and calls are user-initiated. Prompts use bounded workout and
programme summaries. Free-text coaching questions are sent only on request.
The application requests `store: false` and does not log prompts or store replies.

The application-wide cap is $5 in estimated USD per UTC calendar month.
PostgreSQL serialises reservations across members and running containers.
Responses with usage settle their reservation using published conservative
token rates. Timeouts and unknown charges retain the reservation. The per-member
Training page displays token totals and estimated or reserved spending. Update
the allowlisted rate table if OpenAI prices change, and reconcile against the
provider dashboard. The cap covers this application's calls through its ledger.

After deployment, check the health endpoint, confirm the new migration completed,
and use a test account to confirm a mobile workout resumes offline and accepts a
set observation. Live coaching smoke tests require consent and use API credit.
See [workout reliability](workout-reliability.md#intelligent-training-and-progression)
for the rules and evidence limits.


## V3 deterministic training coach

Deploy through normal Coolify startup. This release adds no database migration.
The member coaching endpoint returns HTTP 410 to signed-in cached clients.
Existing OpenAI environment configuration, usage records and administrator
external AI workflows are retained. Member coaching uses recorded training
data and requires no provider connection.
