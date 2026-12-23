# Architecture — Zenthor EV CRM

Status: v1 plan. Decisions referenced as `D-xx` live in [`DECISIONS.md`](./DECISIONS.md).

## 1. Overview

```
                ┌─ VPS in Brazil (Hostinger, Campinas; always on, Docker Compose) ─────────────┐
 Browser ─HTTPS─▶ Caddy (reverse proxy, automatic HTTPS via Let's Encrypt)                    │
 (pt-BR UI)     │   ├─ crm.<domain>          → web-production ├─ staging.crm.<domain> → web-staging│
     ▲          │ apps/web — Next.js (standalone build): UI, Server Actions, Route Handlers   │
     │          │   • reads/writes Supabase with the user's JWT (RLS enforced)                │
     │          │   • AI test chat (AI-40) runs packages/ai in "simulation" mode              │
     │          │ apps/worker — one Node.js process per environment, several loops:          │
     │          │   • Channel provider (Baileys, QR-code WhatsApp)  ⇄  WhatsApp               │
     │          │   • Outbound sender (queue, pacing, retries, idempotency)                  │
     │          │   • Media downloader (→ Supabase Storage)                                  │
     │          │   • AI agent runtime (packages/ai, LLM provider)                           │
     │          │   • Scheduler (visit confirmations, cadences, auto-lost, recovery)         │
     │          │   • Health/heartbeat + alerts                                              │
     │          └───────────────┬───────────────────────────────┬─────────────────────────────┘
     │ Realtime (RLS)           │ supabase-js (user JWT)        │ direct Postgres (service role)
     │                          ▼                               ▼
     │          ┌──────────────────── Supabase (region sa-east-1) ────────────────────┐
     └──────────│ Postgres + RLS · Auth · Storage (media) · Realtime (changes+broadcast) │
                │ Tables are also the job queues (outbox pattern, see §5)              │
                └──────────────────────────────────────────────────────────────────────┘
```
Two deployables (web, worker) plus a reverse proxy, all on **one VPS in Brazil (Hostinger, Campinas)** (D-07, D-18). Two environments (`staging`, `production`), each with its own Supabase project and web and worker containers (D-03); there is no Vercel deployment.

## 2. Repository layout (pnpm workspace monorepo, D-01)

| Path | What |
|---|---|
| `apps/web` | Next.js 15 (App Router, TypeScript, Tailwind CSS, shadcn/ui). All pages, Server Actions, Route Handlers. |
| `apps/worker` | Node.js 22 service: WhatsApp connector, queues, scheduler, AI runtime. Built as a Docker image. |
| `packages/core` | Pure TypeScript business rules with no I/O: messaging rules (MSG-*), visit-confirmation planning, opening hours, round-robin, template variables, funnel forecast, permission helpers. 100% unit-tested with Vitest. |
| `packages/ai` | AI agent: prompt builder from `ai_settings`, tool definitions, LLM provider interface + OpenAI implementation (D-05), turn runner. Used by the worker (live) and by the web app (test chat). |
| `packages/db` | Generated Supabase TypeScript types + small typed query helpers shared by web and worker. |
| `supabase/` | `migrations/` (versioned SQL, the only way to change the schema), `seed.sql` (default values, section 8 of the brief), `tests/` (pgTAP RLS and trigger tests). |
| `docs/` | Architecture, data model, plan, progress, decisions. |
| `.github/workflows/` | CI (lint, typecheck, unit tests, DB tests), build/deploy of web and worker images, and transfer of migrations to the VPS. |

## 3. Web app (`apps/web`)

- **Auth:** Supabase Auth, email + password (users created by an admin, no public sign-up). `@supabase/ssr` cookies; middleware protects every route except `/login`.
- **Data access:** Server Components and Server Actions use the user's session, so **RLS is the security boundary** (brief §6). The service-role key is never used in the web app except in the admin-only user-management action (creating Auth users), which re-checks the role server-side.
- **Realtime:** client components subscribe to Supabase Realtime `postgres_changes` (RLS-filtered) for `messages`, `conversations`, `contacts`, `notifications`, and to a Broadcast channel for typing indicators and WhatsApp connection status (NFR-10).
- **i18n:** UI strings in pt-BR, kept in `apps/web/src/i18n/pt-BR.ts` (single locale, but centralised). Dates `DD/MM/YYYY`, `R$` via `Intl` with `pt-BR`, timezone `America/Sao_Paulo` for all rendering and for every "day" computation (D-09).
- **Main areas (navigation):** Conversas · Contatos · Pipeline · Agenda · Tarefas · Estoque · Painel · IA · Ajustes.
- **Design tokens (T1.8):** color, typography, radius, and floating-layer tokens live in `apps/web/src/app/globals.css`.

## 4. WhatsApp connector (`apps/worker`, channel layer)

- **Library:** Baileys used directly inside our worker, version pinned exactly (NFR-06, D-04). No separate Evolution API server: one process to run and monitor, full control over history sync, edits, presence and the send queue.
- **Channel provider abstraction (NFR-07):** the rest of the system only talks to

  ```ts
  interface ChannelProvider {
    connect(): Promise<void>;                 // emits 'qr', 'status'
    disconnect(opts?: { logout?: boolean }): Promise<void>;
    sendMessage(to: string, content: OutboundContent, opts: { idempotencyKey: string }): Promise<{ providerMessageId: string }>;
    editMessage(to: string, providerMessageId: string, newText: string): Promise<void>;
    sendPresence(to: string, state: 'composing' | 'paused'): Promise<void>;
    markRead(to: string, providerMessageIds: string[]): Promise<void>;
    downloadMedia(ref: ProviderMediaRef): Promise<Readable>;
    on(event: 'message' | 'status-update' | 'presence' | 'history' | 'connection', cb): void;
  }
  ```

  Normalised events (`InboundMessage`, `StatusUpdate`, …) are provider-agnostic. A future `MetaCloudApiProvider` (coexistence mode) implements the same interface.
- **Session persistence (NFR-01):** Baileys auth state (creds + signal keys) stored in the `channel_auth_state` table (service-role only) instead of files, so a container restart or redeploy does not need a new QR scan.
- **QR / status (CHAT-01, SET-03):** the worker writes `channels.status` (`disconnected | qr_pending | connecting | connected | logged_out`) and the current QR string (short-lived) to `channels`; the admin Settings page renders it as a QR code via Realtime. Admin actions (connect, reconnect, logout) are rows in `channel_commands` that the worker consumes.
- **History sync (CHAT-02):** `syncFullHistory: false` until T4.5 implements controlled history import; history batches are then upserted idempotently by `(channel_id, provider_message_id)`; contacts are created for 1:1 chats only (groups ignored, D-12). Imported conversations land in the Sales inbox with stage "Novo lead" only if they have no won/lost data — see D-13.
- **Reconnect (NFR-02):** exponential back-off reconnect; if not `connected` for 5 minutes, log an error and persist `channels.last_error`. In-app and email alerts are deferred to the notifications milestone; disconnected status remains visible in a content alert.
- **Linked-device coexistence (NFR-08):** we register as one extra linked device; we never log out other devices and never mark messages as read on WhatsApp automatically (read receipts are sent only when a user opens the conversation, configurable).
- **Inbound pipeline (NFR-03):** every event is written to Postgres **before** anything else happens (message row, then contact/conversation upsert, then jobs: media download and, for eligible new non-imported inbound messages, `ai.reply`). The CRM UI reads only from the database.
- **Ad referral (CONT-04):** `contextInfo.externalAdReply` / referral data from click-to-WhatsApp messages stored in `contacts.ad_referral` (first touch) and on the message.

## 5. Queues and background jobs (D-06)

**Tables are the queues** (outbox pattern) — no Redis. Workers claim rows with `SELECT … FOR UPDATE SKIP LOCKED`, and are woken by `LISTEN/NOTIFY` (triggers emit `NOTIFY`) with a polling fallback every few seconds.

The worker's `DATABASE_URL` must use a direct PostgreSQL connection or the Supabase session pooler on port 5432, never the transaction pooler: `LISTEN` and advisory locks require session affinity. Only types with registered handlers are claimed. Handlers must be idempotent because failed jobs are retried with exponential backoff. The instance holding the advisory lock requeues running jobs when it acquires the lock; other instances stay in standby and retry every 10 seconds.

| Queue | Source table | Notes |
|---|---|---|
| Outbound messages | `messages` where `direction='out' and status='queued'` | Idempotency key = `messages.id` (generated by the browser as `client_id` for optimistic UI, unique). Retries with back-off (max 5), then `failed` → retry button in UI (CHAT-05, NFR-04). **Human messages are sent immediately; AI/automation messages go through a pacing gate** (typing indicator + 2–6 s delay, per-contact serialisation) (MSG-16, AI-26). |
| Generic jobs | `jobs(type, payload, run_at, status, attempts, idempotency_key unique)` | `media.download`, `ai.reply`, `notify.email`, and other registered handlers. |
| Scheduled automated messages | `scheduled_messages` | Visit confirmation M5 (and any future fixed-template automation); M6 was removed by D-95. Business-visible and cancellable. At send time rules are **re-evaluated** (opt-out, pause, opening hours, daily cap, lead replied) via `packages/core`. |
| Periodic ticks | in-process cron (every minute) | cadence step → create task (M9), auto-lost after last follow-up (MSG-13), post-visit task (M7), recovery tasks due (LIST-02), overdue highlighting is computed at read time. Each tick is idempotent (unique constraints on generated tasks). |

Only one worker instance per environment runs (WhatsApp requires one socket). A Postgres advisory lock enforces this.

## 6. AI agent (`packages/ai`)

- **Provider (D-05):** OpenAI behind an `LlmProvider` interface — chat model with tool calling + vision (default `gpt-4.1-mini`, configurable via env), transcription model (default `gpt-4o-mini-transcribe`). Model names are env vars so they can be upgraded without code changes.
- **Versioned runtime (D-113):** `AI_AGENT_VERSION` selects the runner and prompt; it defaults to `v1`, while `v2` is opt-in. V2 returns a structured plan before messages and slots, and records both the plan and agent version with the turn. Staging uses v2; production remains on v1 until the owner approves the evaluation. GPT-5 requests use low reasoning effort and GPT-6 requests use `none`, both without a temperature; the eval matrix uses `gpt-6-luna` and keeps the judge on `gpt-4.1-mini`.
- **T8.2 library boundary:** `packages/ai` is a pure library; it does not access the database or wire runtime routes. T8.3 provides the web test-chat environment and T8.4 provides live worker wiring.
- **Guard and usage:** Every provider call goes through `GuardedLlm`, which reloads live guard state immediately before calling OpenAI. `test_reply` and user-requested `transcription_on_demand` bypass the live-state guard; live replies and automatic transcription do not. Every success or failure is recorded in `ai_usage_events`; token/audio costs use the versioned price table (`2026-12-13`, re-check before go-live).
- **Turn trigger (T8.4):** an eligible inbound message gets an `ai.reply` job only when AI is enabled, the conversation is in Sales and not paused, and its contact is not user-assigned or opted out. The worker waits 8 seconds, drops stale jobs when a newer non-imported inbound exists, and serializes turns with a per-conversation advisory lock. A fresh guard check before inserts prevents a reply after takeover; when no handoff follows, an unassigned contact at null/new-lead stage is assigned to the AI and moved to “IA atendendo.”
- **Inputs:** the last 30 messages (including imported history); ready audio since the last non-system outbound is transcribed first and saved on the message (AI-21); the latest three ready inbound images up to 5 MB are sent as `data:` URLs (AI-20). The turn also receives structured contact fields, `ai_settings` blocks (AI-30…38), store info, live inventory, and catalog status for out-of-stock and discontinued products. The v2 path additionally loads up to 20 prior turns, computes greeting, shown-model, slot, and open-question state, and includes `ai_settings.store_offering` in the authored prompt. `store_offering` is DB-configured for now; the IA settings UI is the owner's frontend work.
- **Tools (function calling):**
  `get_inventory(model?)` (only models/colors with stock > 0 are returned as offerable — INV-04, AI-22), `send_product_photos(product_id, color?, max)` (CHAT-08 reuse, AI-03, AI-24), `send_catalog()` (AI-24), `update_contact(name?, city?, model_interest?)` (AI-23, never free-text notes), `schedule_visit(datetime, product_id?)` (calls the same atomic DB function as humans — VIS-01, AI-06, enforces city rules and opening hours), `handoff(reason, qualification_complete)` (AI-05, AI-11, AI-12).
- **Output:** a list of short messages (enforced by a JSON schema + post-processor that splits long text and strips forbidden content), sent through the paced outbound queue.
- **Guardrails (the "must NOT happen" list):** enabled forbidden rules are injected as hard rules; financing is always blocked, price text is blocked when price disclosure is off, and filler messages are dropped. Transfer language without a `handoff` tool call forces a handoff in the runner (AI-13).
- **Handoff (AI-12):** one DB function `handoff_contact()` does: assign salesperson via round-robin (`packages/core` + `round_robin_state`), move to the first Sales stage, store `conversation.ai_summary`, stop AI for the conversation, create notification for the seller. The transition message is sent by the runner.
- **Logs (AI-41, DASH-11):** every turn writes `ai_turns` (input snapshot, output, tool calls with arguments/results, handoff, model, tokens, rounds, and latency). Every OpenAI provider call also writes an append-only `ai_usage_events` row with purpose, model, token/audio usage, cost, and price-table version.
- **Test chat (AI-40):** the admin-only web Server Action runs the same runner with a `SimulationEnvironment` (in-memory contact/conversation, real RLS-filtered inventory, and simulated tool side effects shown as annotations). It works even when customer-facing AI is disabled and never sends WhatsApp messages. Turns use `mode='test'` and share the AI logs page with live turns; provider usage is recorded with the same turn ID.
- **On-demand transcription (T8.4):** the conversation thread can request a transcript for ready inbound audio. The server action verifies message visibility through the user's RLS client, returns cached transcripts, limits provider calls to 60 per user per hour, and writes successful transcripts for Realtime updates.
- **Live reply retry boundary (D-65):** errors before a customer-visible send can retry through the job runner. After the first visible send, errors are recorded and sent to Sentry but swallowed; repeated invocation also checks for an existing AI response after the target inbound.

## 7. Data flow examples

1. **Inbound lead:** WhatsApp → channel event → worker inserts `messages` (in) → upserts `contacts` (stage "Novo lead", source from referral) and `conversations` → enqueue `media.download` if needed and eligible `ai.reply` → debounce/coalesce the burst, acquire the conversation lock, load the guarded live context and transcribe ready audio → AI claims an unassigned lead (stage "IA atendendo", assignee "IA") → queued replies and tool media use the paced outbound sender → browsers update via Realtime.
2. **Audio transcript:** an authorized seller opens a ready inbound audio message → the user's RLS client verifies access → the server action checks the per-user usage limit, downloads from private Storage with the service role and calls guarded on-demand transcription → the transcript is stored on `messages` and Realtime replaces the thread's transcription button.
3. **Seller sends a message:** browser renders bubble instantly with `client_id` (status *sending*) → Server Action inserts row `status='queued'` → `NOTIFY` → worker sends immediately → updates `status='sent'` + `provider_message_id` → receipts update to *delivered/read*.
4. **Visit scheduled (VIS-01):** Server Action or AI tool calls SQL function `schedule_visit()` which in **one transaction** inserts `visits`, moves the contact to "Visita agendada", logs activity, and inserts `scheduled_messages` for M5 using MSG-01/02 rules. The deprecated M6 RPC parameter is ignored. "My day" is a query over visits/tasks so it is consistent automatically.
5. **Won (PIPE-05):** SQL function `mark_won()` inserts `sales`, decrements `product_variants.quantity` (fails if 0), logs `stock_movements`, moves to "Ganho", sets contact status `customer`.

## 8. Hosting, environments, deployment (D-03, D-07, D-18, D-19)

| | Staging | Production |
|---|---|---|
| Supabase | project `zenthor-crm-staging` (sa-east-1) in a **separate Supabase organization on the Free plan** | project `zenthor-crm-prod` (sa-east-1) in an organization on the **Pro plan** (daily backups, no auto-pause — NFR-21) |
| Web | container `web-staging` at `https://staging.crm.<domain>` | container `web-production` at `https://crm.<domain>` |
| Worker | container `worker-staging` (own WhatsApp session) | container `worker-production` (own WhatsApp session) |
| WhatsApp | test number | store's real number — **only after explicit human approval** |

- **App VPS:** The provisioning and hardening runbook is [`runbooks/vps.md`](./runbooks/vps.md). Hostinger KVM 2 in Campinas, Brazil, with Ubuntu 24.04, 2 vCPU, 8 GB RAM, and 100 GB NVMe. Docker Compose hosts the web app and worker; images are built in GitHub Actions, pushed to GHCR, and deployed over SSH. On lock-connection loss, the worker tries one inbound flush through the pool for at most 5 seconds, then aborts without channel-status writes; on LISTEN-connection loss while holding the lock, it drains inbound work, stops jobs, writes channel status, then releases the lock. Both fatal paths exit with code 1 within 10 seconds; Compose uses `restart: unless-stopped` to recover it.
- **Migrations:** `supabase db push` from the VPS during deployment, using that environment's database URL. Every push to `main` deploys to staging and requires a passing staging health check before production is built with production values and deployed. Production is skipped if `main` has moved past the staged SHA; deployment applies migrations before switching containers, and a migration failure stops the switch. A deploy or production-health failure triggers automatic rollback only if the candidate actually started and remains the latest attempt, followed by a rollback health check. VPS deploy and rollback commands use `flock -w 1800 /opt/zenthor/deploy.lock` from util-linux, and runner scripts come from the workflow revision while the release comes from the candidate SHA. SSH retries and one delayed action retry handle connection failures. Manual `workflow_dispatch` with `action=deploy|rollback` remains available from `main`; the GitHub `production` environment currently has no protection rules, required reviewers, or wait timer. CI transfers migrations with the release but holds no database credentials.
- **Local development:** `supabase start` (Docker) + `pnpm dev`; the worker can run with a `FakeChannelProvider` (no WhatsApp) and a fake LLM provider so everything is testable offline.
- **Trade-off:** one VPS is a single point of failure for web and WhatsApp alike. Mitigations: data lives in Supabase, the VPS is stateless apart from env files (rebuildable from the runbook in under an hour), external uptime monitoring alerts on downtime (NFR-22).

## 9. Observability and operations (NFR-21…23)

- **Errors:** Sentry for web (Next.js SDK) and worker (Node SDK) (D-10). Optional: disabled when DSN is absent.
- **Health:** worker writes `worker_heartbeats` every 30 s (loop lags, queue depth, WhatsApp status); admin "Sistema" page shows them; an external uptime check pings the worker and web `/health` endpoints.
- **Audit (NFR-23):** generic trigger writes `audit_log` for settings tables, stock, assignments and stage changes; contact-facing history is also written to `activities` (CONT-05).
- **Backups (NFR-21):** Supabase daily backups (Pro) + weekly `pg_dump` to Storage from a GitHub Action as a second copy.

## 10. Security

- RLS on every table (see `DATA_MODEL.md`), deny by default; permission checks through `has_permission()` so roles are data, not code.
- Service-role key only in the worker and in server-only code paths; never shipped to the browser.
- Storage buckets private; media served with signed URLs.
- LGPD (NFR-20): opt-out enforced in SQL views used by lists and in the scheduler; contact export respects RLS; deletion of a contact on request anonymises PII (admin action).
