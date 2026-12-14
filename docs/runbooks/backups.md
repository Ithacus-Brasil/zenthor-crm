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

Restore into a fresh Supabase project with a direct database connection URL. `schema.sql` is retained as a reference copy; do not apply it. The Supabase service provides the managed Auth and Storage schemas, while the repository migrations at the recorded Git SHA create the application schema, Auth triggers, Storage policies and buckets, and migration history.

```sh
psql "$TARGET" -v ON_ERROR_STOP=1 -f restore/roles.sql

git clone https://github.com/Ithacus-Brasil/zenthor-crm.git restore-code
cd restore-code
GIT_SHA="$(python3 -c 'import json; print(json.load(open("../restore/manifest.json"))["git_sha"])')"
git checkout "$GIT_SHA"
npx --yes supabase@2.122.1 db push --db-url "$TARGET"
```

The migration push should be run from the repository checkout at `manifest.json`'s `git_sha`. It applies the versioned migrations to a fresh target and creates `supabase_migrations.schema_migrations`. The data-only dump includes Auth and Storage rows, but no `supabase_migrations` rows; those migration records must come from `db push`.

From the directory containing `data.sql`, load data in one transaction. The truncate removes rows seeded by project migrations and clears the default Storage buckets before their source rows are restored. The replication-role setting prevents triggers from recreating rows that are already in the dump; it ends with this `psql` session.

```sh
psql "$TARGET" -v ON_ERROR_STOP=1 --single-transaction <<'SQL'
SET session_replication_role = replica;
SELECT format(
  'TRUNCATE TABLE %s, storage.buckets, storage.objects CASCADE',
  string_agg(format('%I.%I', n.nspname, c.relname), ', ')
)
FROM pg_class AS c
JOIN pg_namespace AS n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind IN ('r', 'p')
  AND NOT EXISTS (SELECT 1 FROM pg_inherits AS i WHERE i.inhrelid = c.oid)
\gexec
\i data.sql
SQL
```

Verify the restored table counts against the source, the `supabase_migrations.schema_migrations` row count against the source when available and the migration files at the manifest Git SHA, that the `on_auth_user_created` trigger exists on `auth.users`, and that the Storage policies exist. At the checked-out Git SHA, `git ls-files 'supabase/migrations/*.sql' | wc -l` provides an independent expected migration count; a difference from the source or target indicates migration-history drift. For an end-to-end check, create a temporary user through the target Auth admin API, verify that its `public.profiles` row is created, and delete the temporary user. Do not print connection URLs, passwords, user tokens, or SQL dump contents in logs or support requests. After validation, remove the extracted plaintext dumps and archive according to the incident's data-handling requirements.

## Local restore drill

The drill copied the repository to `/home/ubuntu/restore-target`, set a distinct project ID and ports, and disabled seed files. Starting that throwaway Supabase stack applied the repository migrations. Running `npx --yes supabase@2.122.1 db push --local` afterward reported that the local database was up to date; its 49 migration-history rows remained intact. The main local stack was not reset and was left at its 109 / 6 / 4 baseline.

The three workflow-equivalent local dumps contained 588 public rows, 110 Auth rows, and 3 Storage rows; `data.sql` contained no migration-history rows. It included 4 Auth users and 3 Storage buckets. Before loading data, the fresh target had no Auth users or identities, but did have 3 migration-seeded Storage buckets. Truncating public tables and Storage buckets/objects therefore avoided duplicate keys; Auth rows loaded without conflicts. `session_replication_role = replica` kept the Auth user trigger from duplicating `public.profiles`, which are included in the public data dump.

| Table | Source rows | Restored rows |
| --- | ---: | ---: |
| contacts | 109 | 109 |
| conversations | 6 | 6 |
| messages | 4 | 4 |
| visits | 12 | 12 |
| sales | 4 | 4 |
| tasks | 6 | 6 |
| product_variants | 3 | 3 |
| products | 3 | 3 |
| ai_usage_events | 41 | 41 |
| audit_log | 143 | 143 |

All ten table counts matched. The source and target each had 49 `supabase_migrations.schema_migrations` rows, the target had the `on_auth_user_created` trigger and 12 Storage policies, and a new user created through the target Auth admin API received a profile. The temporary user was deleted. The throwaway Supabase stack was stopped with `supabase stop --no-backup`; the copied repository and plaintext dump files were removed.

## Production backup relationship

Supabase Pro daily backups remain the primary production recovery copy under T11.4. This weekly encrypted logical backup is a second copy, stored separately as a GitHub Actions artifact for 90 days.
