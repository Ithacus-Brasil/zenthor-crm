# Database backups and restore

## Backup policy

The `Database backups` workflow runs every Sunday at 06:00 UTC for staging and production. It can also be started manually for one environment or both. It creates logical dumps with Supabase CLI 2.122.1, packages the role, schema, and data dumps with a manifest, and encrypts the archive with `age` before uploading it as a 90-day GitHub Actions artifact.

Configure these GitHub Actions secrets:

| Secret | Purpose |
| --- | --- |
| `STAGING_DATABASE_URL` | Staging database connection URL |
| `PRODUCTION_DATABASE_URL` | Production database connection URL |
| `BACKUP_AGE_RECIPIENT` | `age` public recipient shared by both environments |

An environment with no database URL is skipped with a workflow notice. A configured database URL without `BACKUP_AGE_RECIPIENT` fails; the workflow never uploads an unencrypted dump. The workflow does not back up Supabase Storage file contents. The database dump can include `storage.objects` metadata, but media, inventory, and files bucket contents require a separate Storage backup plan.

## Key management

Generate an `age` keypair on a trusted workstation:

```sh
age-keygen -o zenthor-backup.key
```

Use the printed public recipient as `BACKUP_AGE_RECIPIENT`. Keep `zenthor-backup.key` offline with the backup recovery materials; never commit it or put it in GitHub Actions secrets. Losing the private key makes encrypted artifacts unrecoverable.

## Restore

Download the desired `db-backup-<environment>-<timestamp>` artifact and copy the encrypted archive to a restricted working directory. Install `age`, then decrypt and extract it without printing the dump files:

```sh
age --decrypt -i zenthor-backup.key -o backup.tar.gz db-backup-<environment>-<timestamp>.tar.gz.age
mkdir -m 700 restore
tar -xzf backup.tar.gz -C restore
```

Review `restore/manifest.json` to confirm the environment, UTC creation time, source Git SHA, Supabase CLI version, and SHA-256 digests. Compare the digests before restoring:

```sh
cd restore
sha256sum roles.sql schema.sql data.sql
```

Restore into a clean, compatible Supabase Postgres database with a superuser connection. Run the role dump first, then schema, then data. Keep `ON_ERROR_STOP` enabled; restore data in one transaction:

```sh
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -f roles.sql
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 -f schema.sql
psql "$RESTORE_DATABASE_URL" -v ON_ERROR_STOP=1 --single-transaction -f data.sql
```

Do not print connection URLs or SQL dump contents in logs or support requests. After validation, remove the extracted plaintext dumps and archive according to the incident's data-handling requirements.

## Local restore drill

The T11.3b drill used the same Postgres image as the local Supabase stack, `ghcr.io/supabase/postgres:17.11.0.006`, on an isolated mapped port. The source already contained the performance seed. The drill used the same three Supabase CLI dump commands, verified an `age` encrypt/decrypt round-trip, and applied the role, schema, and data dumps in that order with `ON_ERROR_STOP`; the data dump was applied in one transaction.

The standalone image required compatibility preparation before restore. Its `postgres` role was not a superuser, so the drill used `supabase_admin` and pre-created the missing `supabase_functions_admin` and `supabase_realtime_admin` roles (`supabase_privileged_role` was already present). The CLI schema dump did not include all service-managed Auth, Storage, and Functions objects, so the drill prepared 10 enum types, 34 tables, 18 columns, and one sequence from source schema metadata. The data transaction set `session_replication_role = replica` to prevent Auth triggers from duplicating rows present in the dump; the `psql` session ended immediately afterward. This preparation is specific to the standalone local image. A managed Supabase restore target should have its service-managed schemas initialized.

| Table | Source rows | Restored rows |
| --- | ---: | ---: |
| contacts | 609 | 609 |
| conversations | 506 | 506 |
| messages | 50,504 | 50,504 |
| visits | 12 | 12 |
| sales | 4 | 4 |
| tasks | 6 | 6 |
| products | 3 | 3 |
| product_variants | 3 | 3 |
| ai_usage_events | 41 | 41 |
| audit_log | 50,643 | 50,643 |

All ten table counts matched in the completed restore. The standalone-image errors encountered during initial attempts were resolved by the compatibility preparation above; the final roles, schema, and data restore completed successfully. The throwaway container and working directory were removed. The throwaway age identity remained in process memory only and was unset; no key file was written.

## Production backup relationship

Supabase Pro daily backups remain the primary production recovery copy under T11.4. This weekly encrypted logical backup is a second copy, stored separately as a GitHub Actions artifact for 90 days.
