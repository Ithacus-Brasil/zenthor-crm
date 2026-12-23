# Production launch checklist

Complete these steps in order. Keep secret values out of this runbook, PRs, and chat.

1. [ ] **Owner — Supabase project and Auth.** Ensure the `Zenthor Produção` organization is on Pro and create the production project in `sa-east-1`. Disable public sign-ups and set the Auth Site URL to `https://crm.zenthorev.com.br`.

2. [ ] **Owner — GitHub variables and secrets.** In GitHub repository **Settings → Secrets and variables → Actions**, add or verify:

   The Deploy workflow requires all three variables for a production run:

   | Variable | Find the value in | Status |
   | --- | --- | --- |
   | `PRODUCTION_SUPABASE_URL` | Production Supabase project → **Project Settings → Data API** → project URL | Verify |
   | `PRODUCTION_SUPABASE_ANON_KEY` | Production Supabase project → **Project Settings → API Keys** → public/anon key | Verify |
   | `PRODUCTION_SENTRY_DSN_WEB` | Sentry `crm-web` project → **Settings → Client Keys (DSN)** | Verify |

   **Secrets — verify each exists; do not copy values into this file**

   | Secret | Used by | Status |
   | --- | --- | --- |
   | `VPS_HOST` | Deploy workflow | Verify |
   | `VPS_SSH_KEY` | Deploy workflow | Verify |
   | `VPS_KNOWN_HOSTS` | Deploy workflow | Verify |
   | `SENTRY_AUTH_TOKEN` | Optional web-build source-map upload | Verify |
   | `STAGING_DATABASE_URL` | Database backups workflow | Verify |
   | `PRODUCTION_DATABASE_URL` | Database backups workflow | Verify |
   | `BACKUP_AGE_RECIPIENT` | Database backups workflow | Verify |

   `GITHUB_TOKEN` is provided automatically by Actions and is not a repository secret to create. The VPS runbook currently names `VPS_DEPLOY_SSH_KEY`, while `deploy.yml` reads `VPS_SSH_KEY`; it also does not list `VPS_KNOWN_HOSTS`. Reconcile and verify the names in GitHub Settings before dispatch. The backup workflow skips an environment when its database URL is absent.

3. [ ] **Devin — VPS environment files.** On the VPS, preserve any existing file contents, then ensure the two files are owned by `deploy` and mode `600`:

   ```sh
   sudo install -d -o deploy -g deploy -m 700 /opt/zenthor/env
   sudo touch /opt/zenthor/env/production.web.env /opt/zenthor/env/production.worker.env
   sudo chown deploy:deploy /opt/zenthor/env/production.web.env /opt/zenthor/env/production.worker.env
   sudo chmod 600 /opt/zenthor/env/production.web.env /opt/zenthor/env/production.worker.env
   ```

   Use the names in the production examples under `deploy/env/`; web configuration is read in `apps/web/src/lib/supabase/env.ts`, `apps/web/src/lib/supabase/admin.ts`, `apps/web/src/instrumentation.ts`, `apps/web/src/instrumentation-client.ts`, and `apps/web/src/sentry-options.ts`. Worker settings are parsed in `apps/worker/src/config.ts`; Sentry variables are read in `apps/worker/src/sentry.ts`.

   - `production.web.env` required: `APP_ENV`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`.
   - `production.web.env` optional: `OPENAI_API_KEY`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`. `OPENAI_API_KEY` enables the web admin test chat. The example also lists `AI_CHAT_MODEL`, but the current web code does not read it. `NEXT_PUBLIC_SENTRY_DSN` comes from `PRODUCTION_SENTRY_DSN_WEB` at image build time; `SENTRY_AUTH_TOKEN` is a build secret, not a VPS env-file key.
   - `SUPABASE_SERVICE_ROLE_KEY` grants full access; never commit, log, or paste its value.
   - `production.worker.env` required for the production Baileys profile: `DATABASE_URL`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `CHANNEL_PROVIDER`, `APP_ENV`, `WA_SYNC_FULL_HISTORY`.
   - `production.worker.env` optional feature/observability: `OPENAI_API_KEY`, `SENTRY_DSN`, `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE`, `AI_CHAT_MODEL`, `AI_TRANSCRIBE_MODEL`, `AI_DEBOUNCE_MS`. `OPENAI_API_KEY` is needed for the AI-reply smoke test.
   - Optional worker controls: `WORKER_ID`, `LOG_LEVEL`, `HEALTH_PORT`, `POLL_INTERVAL_MS`, `HEARTBEAT_INTERVAL_MS`, `AUTOMATION_TICK_MS`, `WA_VERSION`, `CHANNEL_ID`. Defaults are defined in `apps/worker/src/config.ts`; leave `HEALTH_PORT` at its default for the Compose healthcheck. `FAKE_CONNECT_DELAY_MS` is for the fake provider, not the production Baileys profile.

   `DATABASE_URL` must use the Supabase session pooler or direct connection on port 5432, never the transaction pooler; see [the VPS runbook](vps.md). The web app requires the public Supabase URL/key, and its admin features require the service-role key. Baileys requires the worker Supabase URL and service-role key.

4. [ ] **Devin — production deploy.** Per D-122, push the candidate commit to `main`. The Deploy workflow deploys that SHA to staging and waits for its health check to pass. It then checks whether `main` still points to that SHA; if a newer commit exists, production is skipped. Otherwise it builds with production values and deploys the same SHA. `deploy.sh` applies migrations before switching containers, so a migration failure stops the deploy. The workflow checks production health after a switch; on deploy or health failure, its rollback step proceeds only if the candidate actually started and remains the latest production attempt, otherwise it exits before switching. A rollback health check follows a successful rollback. VPS deploy and rollback commands use `flock -w 1800 /opt/zenthor/deploy.lock`, which requires util-linux's `flock` on the VPS. Runner scripts come from the workflow revision, separately from the candidate release. SSH connection attempts retry up to five times, with one additional action retry after 90 seconds if SSH remains unavailable. Manual **Run workflow** remains available from `main` with `action=deploy` or `action=rollback`; the production environment currently has no protection rules, required reviewers, or wait timer. After a successful deployment, check `https://crm.zenthorev.com.br/api/health` and query the production database:

   ```sql
   select name
   from public.deployment_environment
   where id = 1;
   ```

   The endpoint must return HTTP 200 and the marker must be `production`. `deploy.sh` refuses a production SHA without successful staging history.

5. [ ] **Devin, then Owner — catalog and stock.** Wait for the catalog/settings copy script in a later PR. Use it to copy catalog and settings only, with stock set to zero; do not copy demo records. The Owner then enters real stock.

6. [ ] **Owner, then Devin — users.** The Owner supplies the approved user list. Devin creates accounts with `pnpm create-user` using the production Supabase URL and service-role key; provide initial passwords through the approved secure channel, not this runbook or chat.

7. [ ] **Devin — demo data.** Follow [the demo-data runbook](demo-data.md) to remove staging demos and report the returned `total` as `0`. From an authenticated production admin session, call `select public.demo_data_counts();`; its `total` must also be `0`.

8. [ ] **Owner — WhatsApp.** Scan the store WhatsApp QR code in the production CRM.

9. [ ] **Both — smoke test and backup.** Verify login, Conversas, an inbound message, an AI reply, and handoff. Then run the Database backups workflow manually with `environment=production` and confirm the run completes and uploads its encrypted artifact.
