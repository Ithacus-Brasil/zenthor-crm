# Zenthor EV CRM

Zenthor CRM is a customer relationship management system for Zenthor EV, an electric scooter and motorcycle store in Goiânia.
It brings WhatsApp conversations, inventory, sales workflows, and an AI assistant together in one application.

## Repository layout

| Path                | Purpose                                                       |
| ------------------- | ------------------------------------------------------------- |
| `apps/web`          | Next.js web application                                       |
| `packages/core`     | Shared TypeScript business rules and date/currency formatting |
| `packages/db`       | Shared Supabase database types                                |
| `supabase`          | Local Supabase config, migrations, and pgTAP tests            |
| `docs`              | Architecture, implementation plan, decisions, and progress    |
| `.github/workflows` | Continuous integration                                        |

## Prerequisites

- Node.js 22
- pnpm (managed through Corepack)
- Docker for local Supabase development, added in T1.2

## Local setup

```sh
nvm install 22
nvm use 22
corepack enable
pnpm install
pnpm dev
```

The web app is available at <http://localhost:3000>. Authentication requires the local Supabase environment described below.

## Database development

| Command         | Purpose                                         |
| --------------- | ----------------------------------------------- |
| `pnpm db:start` | Start the local Supabase stack                  |
| `pnpm db:stop`  | Stop the local Supabase stack                   |
| `pnpm db:reset` | Rebuild the local database from migrations      |
| `pnpm db:test`  | Run the pgTAP database tests                    |
| `pnpm db:types` | Regenerate the shared database TypeScript types |

Schema changes must be made through versioned SQL migrations in `supabase/migrations`.

The T11.1 migration enables `pg_cron` and schedules `zenthor-system-monitor` every minute. Postgres evaluates WhatsApp and worker health independently of the worker; outage and recovery notifications are in-app only while email delivery awaits a provider key (D-74).

See the [backup and restore runbook](docs/runbooks/backups.md) for restoring a clean Supabase project from the source database's recorded migration state before loading its data. The [performance runbook](docs/runbooks/performance.md) covers T11.3 measurements.

## Local authentication

1. Start the local stack with `pnpm db:start`.
2. Copy `.env.example` to `apps/web/.env.local`.
3. Run `pnpm exec supabase status -o env` and copy `API_URL`, `ANON_KEY`, and `SERVICE_ROLE_KEY` into `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, and `SUPABASE_SERVICE_ROLE_KEY` in `apps/web/.env.local`. Keep the service role key server-only and do not commit this file.
4. Create an admin user (the default role) with:

   ```sh
   pnpm --silent create-user -- --email admin@example.com --password '<password>' --name 'CRM Admin'
   ```

   Add `--role seller` or `--role manager` to create a user with another role.

5. Run `pnpm dev` and sign in at <http://localhost:3000/login>. Public sign-up is disabled.

After signing in, an administrator can manage store details, opening hours, and holidays under **Configurações › Loja**, and manage team access under **Configurações › Usuários**. New users receive an initial password set by the administrator; invite emails are not sent in v1.

## LGPD requests

An administrator handles a contact anonymisation request from that contact's page using **Anonimizar contato (LGPD)**. Review the removal and retention summary, then type `ANONIMIZAR` to confirm the irreversible action. Messages are deleted and media is purged by a retryable worker job; business aggregates remain for reporting. A later inbound message from the same number creates a new lead. See the [VPS runbook](docs/runbooks/vps.md#lgpd-requests).

## Scripts

| Command             | Purpose                                               |
| ------------------- | ----------------------------------------------------- |
| `pnpm dev`          | Start the web app                                     |
| `pnpm create-user`  | Create an admin-managed auth user                     |
| `pnpm build`        | Build the web app                                     |
| `pnpm lint`         | Lint all workspaces                                   |
| `pnpm typecheck`    | Type-check all workspaces                             |
| `pnpm test`         | Run tests in all workspaces                           |
| `pnpm format`       | Format all workspaces and repository files            |
| `pnpm format:check` | Check formatting across the repository and workspaces |

## Environments

Pushes to `main` deploy to staging; production is dispatched from `main` only after the same commit has deployed to staging successfully. See the [VPS runbook](docs/runbooks/vps.md) for promotion, rollback, release retention, and operational details, and [Architecture §8](docs/ARCHITECTURE.md#8-hosting-environments-deployment-d-03-d-07) for the environment overview.
