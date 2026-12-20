# Local frontend development on Windows

Run the web app locally against the shared staging Supabase project, `zenthor-crm-staging` (ref `hpsqkcpljqrixylxevmy`). Use an existing staging account.

## Prerequisites

- Windows and Git for Windows.
- Node.js 22. The repository’s `.nvmrc` specifies `22`; use nvm-windows or the official Node.js 22 installer.
- Enable Corepack, which reads the root `packageManager` pin (`pnpm@10.34.10`):

  ```powershell
  corepack enable
  pnpm --version
  ```

  Confirm the reported pnpm version is `10.34.10`.

- The repository has no `.gitattributes`; `.editorconfig` specifies LF, and Prettier uses that setting because its config does not override `endOfLine`. Before cloning, set:

  ```powershell
  git config --global core.autocrlf false
  ```

## Clone, configure, and run

In PowerShell, install and select Node 22 with nvm-windows if you use it. If you use the official installer, skip the `nvm` commands.

```powershell
git clone https://github.com/Ithacus-Brasil/zenthor-crm.git
Set-Location zenthor-crm
nvm install 22
nvm use 22
corepack enable
pnpm install
```

Create `apps/web/.env.local` and set the variables described below. Then start the web app from the repository root:

```powershell
pnpm dev
```

Open `http://localhost:3000` and sign in with an existing staging user.

If PowerShell blocks the `pnpm` script shim, try `pnpm.cmd` (and `corepack.cmd` if needed). Change the current-user execution policy to `RemoteSigned` only if your organization permits it; no policy change is needed otherwise.

## `apps/web/.env.local`

Set only what the feature you are working on needs. Values are intentionally not included here.

| Variable | Requirement | Purpose and source |
| --- | --- | --- |
| `NEXT_PUBLIC_SUPABASE_URL` | Required | The staging project URL. In the Supabase dashboard, select the staging project and open **Project Settings → Data API → Project URL**. |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Required | The client-safe Supabase key. Find it at **Project Settings → API Keys**; use the publishable/public key, or the legacy anon key if that is what the project exposes. |
| `SUPABASE_SERVICE_ROLE_KEY` | Optional for ordinary UI work; required for privileged server-only features | The service-role/secret key is at **Project Settings → API Keys**. It is used by user creation and password reset, the admin AI test chat, and on-demand conversation audio transcription. It has full access: never commit it, expose it to the browser, or paste it in chat. |
| `APP_ENV` | Optional; set it to `local` for local development | This does not select the Supabase project. `/dev/ui` is hidden only when this is `production`; Sentry uses it as the environment label when no Sentry-specific environment is set. |
| `OPENAI_API_KEY` | Optional | The web app uses it for the admin AI test chat and on-demand conversation audio transcription. The app can run without it; those features report as not configured. Obtain it from OpenAI, not Supabase. |
| `SENTRY_DSN`, `NEXT_PUBLIC_SENTRY_DSN` | Optional | Enable server-side and browser-side Sentry reporting. The app runs without either DSN; these are obtained from Sentry, not Supabase. |
| `SENTRY_ENVIRONMENT`, `SENTRY_RELEASE` | Optional | Sentry event metadata only. |
| `SENTRY_AUTH_TOKEN` | Optional; leave unset for local UI work | Used by the Next.js Sentry configuration for optional source-map uploads. It and the optional `SENTRY_ORG` / `SENTRY_PROJECT` settings are managed in Sentry, not Supabase. |

The password login uses Supabase password authentication and an internal app redirect. It does not require adding a local URL to the Supabase Auth redirect allow-list.

The worker is not needed to run or style the web UI. Background jobs, including queued WhatsApp and AI work, will not run locally unless a worker is separately started.

## Checks before a PR

CI skips draft PRs and docs-only changes, a newer push cancels the older run, and you mark the PR "Ready for review" to run it.

Run the focused web checks from the repository root:

```powershell
pnpm --filter @zenthor/web test
pnpm --filter @zenthor/web lint
pnpm --filter @zenthor/web typecheck
pnpm --filter @zenthor/web format:check
node apps/web/scripts/check-ui-tokens.mjs
```

The web lint script already runs the token guard; the standalone command is useful when checking tokens directly.

For screenshots, set `UI_EMAIL` and `UI_PASSWORD` in the current PowerShell session to an existing staging account. `UI_BASE_URL` is optional and defaults to `http://localhost:3000`; `UI_OUT` optionally overrides the default `ui-shots/<short-sha>` output directory. Then run:

```powershell
pnpm --filter @zenthor/web ui:shots
```

## Shared staging safety

Staging is a shared database. A record created by the local app appears in staging and is visible to other staging users. **Never run `supabase db reset`, `supabase db push`, or migrations against staging.** Keep schema, server-action, and data changes with Devin; do frontend-only work against the existing schema and data.
