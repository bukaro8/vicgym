# Catalogue installation and V2 Phase 1 deployment

## Ownership and commands

PostgreSQL owns existing catalogue records. Application startup runs Prisma migrations and starts the supplied server command. It never installs content or promotes an administrator.

- `npm run catalogue:install` explicitly installs the bundled baseline.
- `npm run catalogue:import -- v1-baseline` explicitly requests that version.
- `npm run db:seed` remains a compatibility alias for installation.
- `npm run admin:bootstrap` promotes an existing account selected by ADMIN_EMAIL. Sign in first. Missing configuration/account fails the command.

Install/import is additive and transactional. It preserves existing exercise IDs/slugs and skips existing exercises entirely, including their media and muscle mappings. Existing equipment and muscle fields are preserved. Missing baseline equipment photos can be inserted without replacing existing references. A PostgreSQL transaction advisory lock serialises imports. A version/checksum receipt is written only on success. Repeating a completed version is a no-op; a changed checksum fails explicitly. Initial installation on a populated database adds missing baseline identities and records the receipt.

The current importer supports the named baseline only. Future versions must be explicitly registered with an immutable payload and checksum, retaining earlier payloads and handlers. This phase intentionally provides no command for replacing existing editorial data. A future deliberate correction requires a separately reviewed, narrowly scoped migration/import with its own conflict policy. Do not edit an already imported payload and reuse its version.

Instructions and extra equipment requirements still have source-file consumers in V1. This phase changes catalogue write ownership; moving those fields to runtime database editing remains a later phase.

## Backup and restoration before deployment

Use PostgreSQL client tools compatible with the server. Identify the exact database/service and stop application writes during the backup window. Preserve media in public assets by retaining the deployed image, and separately back up any externally imported media. Keep secrets outside repository files.

Run from an authorised administrative environment against the intended database:

```sh
pg_dump --format=custom --no-owner --file=vicgym-before-phase1.dump "$DATABASE_URL"
pg_restore --list vicgym-before-phase1.dump
```

Copy the dump off the Coolify host with restricted access and retain the previous image digest, migration ledger and deployment configuration. A dump is verified only after a restoration rehearsal into a separate empty database:

```sh
pg_restore --exit-on-error --no-owner --dbname="$RESTORE_DATABASE_URL" vicgym-before-phase1.dump
```

Use a newly created isolated restore database. Never point restoration at the active database. Compare users, programme/version/session/set counts, active pointers, catalogue IDs/slugs and media reachability. Start a compatible image against the restored copy and check history plus a workout. Record elapsed recovery time. Browser-only pending offline changes require preservation of device storage and cannot be recovered from this dump.

## Fresh installation

1. Provision PostgreSQL with persistent storage and scheduled off-host backups.
2. Configure DATABASE_URL, APP_ORIGIN and email settings as described in the Coolify guide.
3. Build and deploy this image. Startup applies the additive schema migrations.
4. Before opening onboarding, run `npm run catalogue:install` inside this container. Repeat safely if interrupted.
5. Sign in with the intended admin email, then run `npm run admin:bootstrap` with ADMIN_EMAIL configured.
6. Verify login, catalogue images, programme creation and workout completion. Restart twice and verify the catalogue persists.

Catalogue installation is an operator step. The HTTP health check verifies application/database readiness; it does not certify that onboarding content has been installed.

## Existing installation upgrade

1. Complete and verify the backup/restore procedure above.
2. Record the running image digest and disable automatic rollback to older entrypoints.
3. Deploy this image. Startup continues to run migrate-deploy, which adds only CatalogueImport.
4. Existing catalogue rows already work without import. Run `npm run catalogue:install` once if adopting the baseline receipt and adding any missing baseline entries is desired. Review this additive effect first.
5. Bootstrap an admin only when needed. Existing roles are preserved automatically.
6. Compare IDs, counts and active workouts, then repeat restarts and check edited availability, muscle joins and media.

Do not reset the database or replay historical SQL migrations manually. No user, workout, programme or offline payload changes are introduced by this phase.

## Rollback protection

The safe rollback target is an image built with this Phase 1 entrypoint and importer. Keep the additive ledger table when rolling back application functionality. An older unmodified image still executes its original destructive-upsert seed, irrespective of the new ledger.

If older application code must run, build a compatibility image with this entrypoint or explicitly override its entrypoint to run migrations and the old server without seed/bootstrap. Verify that exact image in staging. Pin the digest in Coolify and disable automated deployment of earlier images. A compose command override alone may leave the old ENTRYPOINT active.

For stronger database enforcement after adopting admin writes, use separate release/import credentials and revoke catalogue INSERT/UPDATE/DELETE from the normal application role, including ownership-derived privileges. This requires a reviewed role/ownership rollout and is optional for the current small deployment. The ledger alone does not stop a privileged old container. Never permit an old image holding unrestricted credentials to auto-start.

Prefer forward repairs and a compatible image rollback. Restoring the pre-upgrade backup loses subsequent writes and requires an explicit recovery window and reconciliation of device queues. This additive migration needs no down migration.

## Verification

CI uses an isolated PostgreSQL database, installs the catalogue, executes verify:catalogue, then runs normal checks, workout-completion verification and build. verify:catalogue deliberately changes test catalogue values, invokes the real entrypoint three times and confirms IDs, availability, associations and media remain intact after a repeated explicit import. It rejects database names that do not end in _test. Run only against disposable test data.
