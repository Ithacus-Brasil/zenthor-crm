# VPS runbook

## Provisioning

The server is a Hostinger KVM 2 in Campinas, Brazil (about 100 km from São Paulo), provisioned 12/12/2026 with Ubuntu 24.04, 2 vCPU, 8 GB RAM, and 100 GB NVMe. D-18 sizing guidance remains a minimum of 2 vCPU, 2 GB RAM plus 2 GB swap, and 40 GB SSD; 4 GB RAM is recommended.

## Access

SSH to the server only as `deploy`. The account is in the `sudo` group and uses a password for sudo; it is also in the `docker` group. Its `authorized_keys` contains two ed25519 keys: Devin admin and GitHub Actions. The organization secrets are `VPS_HOST`, `VPS_DEPLOY_SSH_KEY`, `VPS_GHA_DEPLOY_SSH_KEY`, and `VPS_DEPLOY_SUDO_PASSWORD`. Root login and SSH password login are disabled.

## SSH hardening

`/etc/ssh/sshd_config.d/00-zenthor-hardening.conf` contains:

```text
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
PubkeyAuthentication yes
AuthenticationMethods publickey
MaxAuthTries 3
X11Forwarding no
AllowUsers deploy
```

The `00-` prefix is required because sshd uses the first matching value and `50-cloud-init.conf` enables passwords.

## Firewall, updates, and Docker

UFW defaults to denying incoming traffic and allows only `22/tcp`, `80/tcp`, and `443/tcp`. Unattended upgrades use `/etc/apt/apt.conf.d/20auto-upgrades`; fail2ban's `sshd` jail bans an address for one hour after five retries.

Docker CE 29 and the Compose v5 plugin are installed from the official Docker apt repository. `/etc/docker/daemon.json` configures `json-file` logs at 10 MB per file with five files and enables `live-restore`. The application directory is `/opt/zenthor`, owned by `deploy`.

Docker-published ports bypass UFW. Only Caddy publishes `80/tcp`, `443/tcp`, and `443/udp`; web and worker containers have no published ports and use the application network.

## First-time setup

As `deploy`, create `/opt/zenthor/releases` and `/opt/zenthor/env`. Copy the matching `deploy/env/*.example` file to `/opt/zenthor/env/<environment>.<service>.env`, fill in the environment-specific values, and set ownership to `deploy:deploy` and mode `600`. `DATABASE_URL` must use the Supabase session pooler or direct connection on port 5432, never the transaction pooler; use `postgresql://user:password@host:5432/postgres?sslmode=verify-full&sslrootcert=/certs/supabase-ca.crt`. The committed `deploy/certs/supabase-root-2021-ca.crt` is mounted at that path in worker and migration containers. `SUPABASE_SERVICE_ROLE_KEY` is required by the web app's admin user-creation path and by the Baileys worker.

The deploy workflow copies `deploy/`, `supabase/config.toml`, and `supabase/migrations/` to `/opt/zenthor/releases/<sha>/`, then updates `/opt/zenthor/current`. It logs in to GHCR with the job's `GITHUB_TOKEN`; no long-lived registry PAT is stored on the VPS.

## Worker image smoke test

Run this after building the worker image. It starts the worker with an unreachable database and requires a nonzero exit caused by the expected connection refusal. The timeout keeps CI bounded; the check fails if the image has an unresolved module import or does not reach the database check.

```sh
set -euo pipefail
image="${WORKER_IMAGE:?set WORKER_IMAGE to the image under test}"
set +e
output="$(timeout --kill-after=2s 15s docker run --rm \
  -e DATABASE_URL=postgresql://x:y@127.0.0.1:1/x \
  -e APP_ENV=staging \
  "$image" 2>&1)"
status=$?
set -e
printf '%s\n' "$output"

if [[ "$status" -eq 0 || "$status" -eq 124 || "$status" -eq 137 ]]; then
  echo "Expected a bounded database connection failure, got exit status $status." >&2
  exit 1
fi
if [[ "$output" == *ERR_MODULE_NOT_FOUND* || "$output" != *ECONNREFUSED* ]]; then
  echo 'Expected ECONNREFUSED without ERR_MODULE_NOT_FOUND.' >&2
  exit 1
fi
```

## Manual staging deploy fallback

When GitHub Actions is unavailable, build the worker as `ghcr.io/ithacus-brasil/zenthor-crm-worker:<sha>` and the web app as `ghcr.io/ithacus-brasil/zenthor-crm-web:<sha>-staging` using the staging Supabase URL/anon key, staging Sentry DSN, `APP_ENV=staging`, and `SENTRY_RELEASE=<sha>`. Transfer both images with `docker save ... | ssh deploy@<host> docker load`.

Copy `deploy/`, `supabase/config.toml`, and `supabase/migrations/` into `/opt/zenthor/releases/<sha>/`, update `/opt/zenthor/current`, and run:

```sh
cd /opt/zenthor/current/deploy
SKIP_IMAGE_PULL=1 ./scripts/deploy.sh staging <sha>
```

This applies migrations through Supabase CLI 2.122.1 from the VPS, waits for the Caddy, web, and worker healthchecks, and prunes dangling images. The worker starts with `CHANNEL_PROVIDER=baileys` and `WA_SYNC_FULL_HISTORY=false`; do not issue a WhatsApp connect command during staging setup.

## Health, logs, rollback, and DNS

The T11.1 migration schedules the `zenthor-system-monitor` pg_cron job every minute. It checks for five-minute WhatsApp and active-worker outages in Postgres, so detection continues when the worker is down. It sends in-app outage and recovery notifications to active admins; email remains deferred under D-74. Inspect the single scheduled job with:

```sql
select jobname, schedule, command
from cron.job
where jobname = 'zenthor-system-monitor';
```

The migration unschedules an existing job with this name before creating it; do not add a second monitor job manually.

```sh
cd /opt/zenthor/current/deploy
docker compose --project-name zenthor --env-file .env -f compose.yml ps
docker compose --project-name zenthor --env-file .env -f compose.yml logs -f caddy web-staging worker-staging
docker compose --project-name zenthor --env-file .env -f compose.yml exec caddy wget -qO- http://web-staging:3000/api/health
```

For rollback, point `/opt/zenthor/current` to the previous release if needed, then run its deploy script. Set `SKIP_IMAGE_PULL` to `1` when the previous image is already on the VPS, or `0` to pull it:

```sh
SKIP_MIGRATIONS=1 SKIP_IMAGE_PULL=<0|1> /opt/zenthor/releases/<previous sha>/deploy/scripts/deploy.sh <env> <previous sha>
```

Migrations are forward-only; a schema rollback requires a new forward migration. Pushes to `main` deploy staging only. Production deploys must use the Deploy GitHub Actions `workflow_dispatch` from `main` with `inputs.ref=main`; the current GitHub plan does not provide required environment reviewers.

The CRM domains `staging.crm.zenthorev.com.br` and `crm.zenthorev.com.br` use Registro.br for DNS and DNSSEC. DNS A records are not live yet, so Caddy may log ACME issuance errors until both records point to this VPS. Certificates should issue automatically after DNS propagates. If SSH access is lost, use the Hostinger hPanel browser terminal.
