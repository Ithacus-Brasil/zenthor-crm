# Database backups and restore

## Backup policy

The `Database backups` workflow runs every Sunday at 06:00 UTC for staging and production. It can also be started manually for one environment or both. It creates logical dumps with Supabase CLI 2.122.1, packages the role, schema, and data dumps with a manifest, and encrypts the archive with `age` before uploading it as a 90-day GitHub Actions artifact.

Configure these GitHub Actions secrets:

| Secret | Purpose |
| --- | --- |
| `STAGING_DATABASE_URL` | Staging database connection URL |
| `PRODUCTION_DATABASE_URL` | Production database connection URL |
| `BACKUP_AGE_RECIPIENT` | `age` public recipient shared by both environments |

An environment with no database URL is skipped with a workflow notice. A configured database URL without `BACKUP_AGE_RECIPIENT` fails; the workflow never uploads an unencrypted dump. The workflow does not back up Supabase Storage file contents. The database dump can include `storage.objects` metadata, but media, inventory, and files bucket contents require a separate Storage backup; see the [media backup plan](media-backup-plan.md) proposal.

## Key management

Generate an `age` keypair on a trusted workstation:

```sh
age-keygen -o zenthor-backup.key
```

Use the printed public recipient as `BACKUP_AGE_RECIPIENT`. Keep `zenthor-backup.key` offline with the backup recovery materials; never commit it or put it in GitHub Actions secrets. Losing the private key makes encrypted artifacts unrecoverable.

## Restore

Download the desired `db-backup-<environment>-<timestamp>` artifact to a restricted working directory. Use one root directory for the entire restore:

```sh
umask 077
export RESTORE_DIR="$HOME/zenthor-restore"
: "${BACKUP_ARTIFACT:?Set BACKUP_ARTIFACT to the downloaded .tar.gz.age path}"
mkdir -p "$RESTORE_DIR/backup"
age --decrypt -i "$HOME/zenthor-backup.key" \
  -o "$RESTORE_DIR/backup/backup.tar.gz" \
  "$BACKUP_ARTIFACT"
tar -xzf "$RESTORE_DIR/backup/backup.tar.gz" -C "$RESTORE_DIR/backup"
```

Verify the dump digests against the manifest before restoring:

```sh
python3 - "$RESTORE_DIR/backup" <<'PY'
import hashlib
import json
import sys
from pathlib import Path

backup = Path(sys.argv[1])
manifest = json.loads((backup / "manifest.json").read_text(encoding="utf-8"))
for name, expected in manifest["sha256"].items():
    digest = hashlib.sha256((backup / name).read_bytes()).hexdigest()
    if digest != expected:
        raise SystemExit(f"Checksum mismatch: {name}")
print("Backup dump checksums verified.")
PY
```

The manifest's `latest_migration` and `migration_count` record the applied migration state queried from the source database. `workflow_sha` identifies the workflow revision and is informational only; it does not identify the production schema. Migration files are assumed immutable once merged and retained in `main`.

```sh
git clone --branch main --single-branch \
  https://github.com/Ithacus-Brasil/zenthor-crm.git \
  "$RESTORE_DIR/code"
```

Trim migrations newer than the source database's last applied version. The script reads both migration values from the backup manifest, edits only the clone, and stops unless the remaining file count matches the source count:

```sh
python3 - "$RESTORE_DIR/backup/manifest.json" "$RESTORE_DIR/code/supabase/migrations" <<'PY'
import json
import re
import sys
from pathlib import Path

manifest = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
migrations = Path(sys.argv[2])
latest = manifest["latest_migration"]
expected_count = manifest["migration_count"]
if not isinstance(latest, str) or (latest and not re.fullmatch(r"\d+", latest)):
    raise SystemExit("Invalid latest_migration in backup manifest")
if not isinstance(expected_count, int) or expected_count < 0:
    raise SystemExit("Invalid migration_count in backup manifest")

latest_version = int(latest) if latest else -1
for path in migrations.glob("*.sql"):
    prefix, separator, _ = path.name.partition("_")
    if not separator or not prefix.isdigit():
        raise SystemExit(f"Invalid migration filename: {path.name}")
    if int(prefix) > latest_version:
        path.unlink()

remaining = list(migrations.glob("*.sql"))
if len(remaining) != expected_count:
    raise SystemExit(
        f"Migration count mismatch: expected {expected_count}, found {len(remaining)}"
    )
print(f"Migration set verified: {len(remaining)} files.")
PY
```

Create a fresh Supabase project with a direct database connection URL in `TARGET`. Restore roles, then apply the trimmed migration set from the clone. `schema.sql` is retained as a reference copy; do not apply it. Supabase provides the managed Auth and Storage schemas, while these migrations create the application schema, Auth triggers, Storage policies and buckets, and `supabase_migrations.schema_migrations`.

```sh
: "${TARGET:?Set TARGET to the fresh project direct database connection URL}"
psql "$TARGET" -v ON_ERROR_STOP=1 -f "$RESTORE_DIR/backup/roles.sql"
cd "$RESTORE_DIR/code"
npx --yes supabase@2.122.1 db push --db-url "$TARGET"
```

The data-only dump includes Auth and Storage rows but no `supabase_migrations` rows. Load it in one transaction after the migration push. The truncate removes rows seeded by project migrations and clears the default Storage buckets before their source rows are restored. The replication-role setting prevents triggers from recreating rows already in the dump; it ends with this `psql` session.

```sh
psql "$TARGET" -v ON_ERROR_STOP=1 --single-transaction \
  -v "data_file=$RESTORE_DIR/backup/data.sql" <<'SQL'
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
\i :data_file
SQL
```

Verify the restored table counts, that `supabase_migrations.schema_migrations` has `migration_count` rows, that the `on_auth_user_created` trigger exists on `auth.users`, and that Storage policies exist. For an end-to-end check, create a temporary user through the target Auth admin API, verify that its `public.profiles` row is created, and delete the temporary user. Do not print connection URLs, passwords, user tokens, or SQL dump contents in logs or support requests. After validation, remove the extracted plaintext dumps and archive according to the incident's data-handling requirements.

## Local restore drill

The drill copied the repository to `/home/ubuntu/restore-target`, set a distinct project ID and ports, and disabled seed files. Starting that throwaway Supabase stack applied the repository migrations. The source and target each had 49 migration-history rows and 49 migration files; the manifest count check would retain all 49. Running `npx --yes supabase@2.122.1 db push --local` afterward reported that the local database was up to date. The main local stack was not reset and was left at its 109 / 6 / 4 baseline.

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
