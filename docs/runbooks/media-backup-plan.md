# Media backup plan (proposal)

Status: **proposal, not implemented**. It costs nothing. Approve it before any code is written.

## Problem

The weekly `Database backups` workflow (see [backups.md](backups.md)) dumps Postgres only. It includes the `storage.objects` metadata, but not the file bytes in the three private Storage buckets:

| Bucket | Holds | Recoverable elsewhere? |
| --- | --- | --- |
| `media` | WhatsApp photos, audio, video and documents (inbound and outbound) | No. WhatsApp media URLs expire, and the customer's copy is not ours. |
| `inventory` | Catalog photos per model and colour | Partly: the owner's originals |
| `files` | Saved files (price lists, brochures) sent from Conversas | Partly: the owner's originals |

If a Storage object is deleted, or the Supabase project is lost, these files can't be restored.

**Current size (staging, 2026-12-18):** 48 objects, 18 MB, all in `media`.

**Production estimate:** about 100 media messages a day at 100–300 KB means 0.3–1 GB a month. A full year is roughly 4–12 GB.

## Options considered

| Option | Cost | Off-site from Supabase | Incremental | Effort |
| --- | --- | --- | --- | --- |
| A. Add Storage bytes to the weekly GitHub Actions artifact | R$0 | Yes (GitHub) | No: full copy weekly | Small |
| **B. Nightly incremental mirror on the VPS (recommended)** | **R$0** | **Yes (Hostinger)** | **Yes** | **Small–medium** |
| C. Mirror to Cloudflare R2 free tier (10 GB) | R$0 until 10 GB | Yes (Cloudflare) | Yes | Medium; needs a new account |
| D. Backblaze B2 or a paid bucket | about US$6/TB/month | Yes | Yes | Medium; costs money |

**A is not viable past a few months.** A full weekly copy kept for 90 days is about 13 copies. At 1 GB that is 13 GB of artifacts, well above the GitHub artifact storage included in the plan.

## Recommendation: B, a nightly incremental mirror on the VPS

The VPS already runs the worker and is a different provider from Supabase, so it's a real second copy at no cost.

### Design

1. **The job:** a worker job, `storage.mirror`, scheduled nightly at 03:30 America/Sao_Paulo through the existing jobs queue and pg_cron. It runs once per environment.
2. **Access:** it uses the worker's existing service-role access, so no new credentials. It lists `storage.objects` for the 3 buckets and downloads objects that are missing from the mirror or whose `updated_at`/`etag` changed.
3. **Where files go:** each object is written to `/opt/zenthor/backups/storage/<environment>/<bucket>/<object path>`.
   - It's a new bind-mounted volume, used only by the worker.
   - The directory is mode 700 and owned by the worker user, outside any web-served path.
   - Each file is written to a temporary name and then renamed, so a half-downloaded file never replaces a good one.
4. **Deletions:** an object deleted in Storage moves to `.trash/<yyyy-mm-dd>/` in the mirror, and the trash is purged after 30 days. This lets us recover from an accidental delete for 30 days.
5. **LGPD:** an anonymized contact's media is gone from the mirror within 30 days, through the same deletion path. The anonymization runbook will document this window.
6. **Health:** `worker_heartbeats` records the last mirror run, with object count, bytes and failures. Ajustes › Sistema then shows "Backup de mídia: última execução …" with no new UI components. A run that fails twice in a row raises an in-app `system_alerts` row, like the existing worker and WhatsApp alerts.
7. **Restore:** `scripts/restore-storage.mjs <environment> <bucket> [prefix]` uploads mirrored files back with the service role. It skips objects that already exist unless `--overwrite` is given.
8. **Disk guard:** the job skips the run and raises an alert if free disk space on the VPS falls below 10 GB. Media then never fills the disk that runs the CRM.

### Limits

- **Same server as the worker:** losing the VPS loses the mirror. Supabase still has the primary copy, so we lose the backup but no data. Losing both Supabase and the VPS at once is the remaining risk.
- **Not encrypted at rest:** the files are protected by file permissions and SSH-only access. Encrypting them with `age` would make incremental sync and restore much heavier for little gain on a single-tenant server.
- **When it outgrows the plan:** past about 10 GB, or once an off-site copy is wanted, add option C (R2 free tier) as a second target of the same job. Above the free tier, option D is the cheapest paid choice.

## Needs from the owner

Only approval of option B. No accounts, secrets or spending. Implementation is one worker PR, plus a deploy change for the volume.
