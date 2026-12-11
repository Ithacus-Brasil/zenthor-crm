# Architecture — Zenthor EV CRM

Status: v1 plan. Decisions referenced as `D-xx` live in [`DECISIONS.md`](./DECISIONS.md).

## 1. Overview

```
                ┌──────────────── VPS (São Paulo, always on, Docker Compose) ─────────────────┐
 Browser ─HTTPS─▶ Caddy (reverse proxy, automatic HTTPS via Let's Encrypt)                    │
 (pt-BR UI)     │   ├─ crm.<domain>          → web-prod     ├─ staging.crm.<domain> → web-staging│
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
Two deployables (web, worker) plus a reverse proxy, all on **one São Paulo VPS** (D-07, D-18). Two environments (`staging`, `production`), each with its own Supabase project, web container and worker container (D-03).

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
| `.github/workflows/` | CI (lint, typecheck, unit tests, DB tests), deploy of migrations and worker image. |

## 3. Web app (`apps/web`)

- **Auth:** Supabase Auth, email + password (users created by an admin, no public sign-up). `@supabase/ssr` cookies; middleware protects every route except `/login`.
- **Data access:** Server Components and Server Actions use the user's session, so **RLS is the security boundary** (brief §6). The service-role key is never used in the web app except in the admin-only user-management action (creating Auth users), which re-checks the role server-side.
- **Realtime:** client components subscribe to Supabase Realtime `postgres_changes` (RLS-filtered) for `messages`, `conversations`, `contacts`, `notifications`, and to a Broadcast channel for typing indicators and WhatsApp connection status (NFR-10).
- **i18n:** UI strings in pt-BR, kept in `apps/web/src/i18n/pt-BR.ts` (single locale, but centralised). Dates `DD/MM/YYYY`, `R$` via `Intl` with `pt-BR`, timezone `America/Sao_Paulo` for all rendering and for every "day" computation (D-09).
- **Main areas (navigation):** Meu dia · Conversas · Pipeline · Contatos · Agenda · Listas · Estoque · Dashboard · Agente IA · Configurações.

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
- **History sync (CHAT-02):** `syncFullHistory: true`; history batches are upserted idempotently by `(channel_id, provider_message_id)`; contacts are created for 1:1 chats only (groups ignored, D-12). Imported conversations land in the Sales inbox with stage "Novo lead" only if they have no won/lost data — see D-13.
- **Reconnect (NFR-02):** exponential back-off reconnect; if not `connected` for 5 minutes, create admin notifications (in-app) and send an email alert (Supabase SMTP / Resend, D-11); status always visible in the top bar.
- **Linked-device coexistence (NFR-08):** we register as one extra linked device; we never log out other devices and never mark messages as read on WhatsApp automatically (read receipts are sent only when a user opens the conversation, configurable).
- **Inbound pipeline (NFR-03):** every event is written to Postgres **before** anything else happens (message row, then contact/conversation upsert, then jobs: media download, AI turn). The CRM UI reads only from the database.
- **Ad referral (CONT-04):** `contextInfo.externalAdReply` / referral data from click-to-WhatsApp messages stored in `contacts.ad_referral` (first touch) and on the message.

## 5. Queues and background jobs (D-06)

**Tables are the queues** (outbox pattern) — no Redis. Workers claim rows with `SELECT … FOR UPDATE SKIP LOCKED`, and are woken by `LISTEN/NOTIFY` (triggers emit `NOTIFY`) with a polling fallback every few seconds.

| Queue | Source table | Notes |
|---|---|---|
| Outbound messages | `messages` where `direction='out' and status='queued'` | Idempotency key = `messages.id` (generated by the browser as `client_id` for optimistic UI, unique). Retries with back-off (max 5), then `failed` → retry button in UI (CHAT-05, NFR-04). **Human messages are sent immediately; AI/automation messages go through a pacing gate** (typing indicator + 2–6 s delay, per-contact serialisation) (MSG-16, AI-26). |
| Generic jobs | `jobs(type, payload, run_at, status, attempts, idempotency_key unique)` | `media.download`, `ai.turn`, `ai.handoff_summary`, `notify.email`, etc. |
| Scheduled automated messages | `scheduled_messages` | Visit confirmations M5/M6 (and any future fixed-template automation). Business-visible and cancellable. At send time rules are **re-evaluated** (opt-out, pause, opening hours, daily cap, lead replied) via `packages/core`. |
| Periodic ticks | in-process cron (every minute) | cadence step → create task (M9), auto-lost after last follow-up (MSG-13), post-visit task (M7), recovery tasks due (LIST-02), overdue highlighting is computed at read time. Each tick is idempotent (unique constraints on generated tasks). |

Only one worker instance per environment runs (WhatsApp requires one socket). A Postgres advisory lock enforces this.

## 6. AI agent (`packages/ai`)

- **Provider (D-05):** OpenAI behind an `LlmProvider` interface — chat model with tool calling + vision (default `gpt-4.1-mini`, configurable via env), transcription model (default `gpt-4o-mini-transcribe`). Model names are env vars so they can be upgraded without code changes.
- **Turn trigger:** inbound message on a conversation where AI is enabled globally (AI-42), not paused (CHAT-12), and the contact is assigned to the pseudo-assignee "IA" (AI-43). Inbound bursts are debounced (~8 s) so several quick messages produce one reply.
- **Inputs:** last N messages (text; images as image inputs — AI-20; audio transcribed first and the transcript stored on the message — AI-21), structured contact fields, `ai_settings` blocks (AI-30…38), store info, live inventory summary.
- **Tools (function calling):**
  `get_inventory(model?)` (only models/colors with stock > 0 are returned as offerable — INV-04, AI-22), `send_product_photos(product_id, color?, max)` (CHAT-08 reuse, AI-03, AI-24), `send_catalog()` (AI-24), `update_contact(name?, city?, model_interest?)` (AI-23, never free-text notes), `schedule_visit(datetime, product_id?)` (calls the same atomic DB function as humans — VIS-01, AI-06, enforces city rules and opening hours), `handoff(reason, qualification_complete)` (AI-05, AI-11, AI-12).
- **Output:** a list of short messages (enforced by a JSON schema + post-processor that splits long text and strips forbidden content), sent through the paced outbound queue.
- **Guardrails (the "must NOT happen" list):** forbidden-rules block injected as hard rules; post-check blocks words like "financiamento" when configured; no filler messages (post-processor drops "um momento…" style messages); the model can only *say* it is transferring if it calls `handoff` in the same turn (AI-13 — verified in code: if the text mentions transfer without a `handoff` call, the runner calls `handoff` itself and logs it).
- **Handoff (AI-12):** one DB function `handoff_contact()` does: assign salesperson via round-robin (`packages/core` + `round_robin_state`), move to the first Sales stage, store `conversation.ai_summary`, stop AI for the conversation, create notification for the seller. The transition message is sent by the runner.
- **Logs (AI-41):** every turn writes `ai_turns` (input snapshot, output, tool calls with arguments/results, handoff reason, model, tokens, latency).
- **Test chat (AI-40):** web Route Handler runs the same runner with a `SimulationEnvironment` (in-memory conversation, tools return real inventory but side effects are simulated and shown in the UI); turns logged with `mode='test'`.

## 7. Data flow examples

1. **Inbound lead:** WhatsApp → Baileys event → worker inserts `messages` (in) → upserts `contacts` (stage "Novo lead", source from referral) and `conversations` → enqueue `media.download` if needed → enqueue `ai.turn` → AI claims contact (stage "IA atendendo", assignee "IA") → replies through the paced queue → browsers update via Realtime.
2. **Seller sends a message:** browser renders bubble instantly with `client_id` (status *sending*) → Server Action inserts row `status='queued'` → `NOTIFY` → worker sends immediately → updates `status='sent'` + `provider_message_id` → receipts update to *delivered/read*.
3. **Visit scheduled (VIS-01):** Server Action or AI tool calls SQL function `schedule_visit()` which in **one transaction** inserts `visits`, moves the contact to "Visita agendada", logs activity, and inserts `scheduled_messages` for M5/M6 computed with MSG-01/02 rules. "My day" is a query over visits/tasks so it is consistent automatically.
4. **Won (PIPE-05):** SQL function `mark_won()` inserts `sales`, decrements `product_variants.quantity` (fails if 0), logs `stock_movements`, moves to "Ganho", sets contact status `customer`.

## 8. Hosting, environments, deployment (D-03, D-07, D-18, D-19)

| | Staging | Production |
|---|---|---|
| Supabase | project `zenthor-crm-staging` (sa-east-1) in a **separate Supabase organization on the Free plan** | project `zenthor-crm-prod` (sa-east-1) in an organization on the **Pro plan** (daily backups, no auto-pause — NFR-21) |
| Web | container `web-staging` at `https://staging.crm.<domain>` | container `web-prod` at `https://crm.<domain>` |
| Worker | container `worker-staging` (own WhatsApp session) | container `worker-prod` (own WhatsApp session) |
| WhatsApp | test number | store's real number — **only after explicit human approval** |

- **One VPS for everything** (D-18): Linux VM in São Paulo (e.g. AWS Lightsail / EC2 `sa-east-1`), Docker Compose with 5 services: `caddy`, `web-staging`, `web-prod`, `worker-staging`, `worker-prod`, all `restart: unless-stopped`, each with a memory limit so staging can never starve production.
- **Sizing:** minimum **2 vCPU, 2 GB RAM + 2 GB swap, 40 GB SSD**; recommended **4 GB RAM**. Estimated steady-state memory: Next.js standalone ≈ 150–300 MB per environment, worker (Baileys + AI calls) ≈ 200–400 MB per environment (peaks during full history sync), Caddy ≈ 30 MB, OS + Docker ≈ 400 MB → ≈ 1.2–1.8 GB in total. Images are **built in GitHub Actions, not on the VPS**, so no build memory is needed there. Media lives in Supabase Storage, so disk is only OS, images and logs.
- **Reverse proxy (D-19):** Caddy with automatic HTTPS (Let's Encrypt) for `crm.<domain>` and `staging.crm.<domain>`; it also adds security headers and gzip. Requires a domain with DNS A records pointing to the VPS (static IP).
- **Web build:** Next.js `output: 'standalone'` in a multi-stage Dockerfile. `NEXT_PUBLIC_*` values are baked at build time, so CI builds one web image per environment.
- **Deploy pipeline (GitHub Actions):** on merge to `main` → run CI → build `web` and `worker` images → push to GHCR (tagged with the commit SHA) → apply Supabase migrations to staging → SSH into the VPS → `docker compose pull && docker compose up -d web-staging worker-staging`. Production: a manual `workflow_dispatch` (with GitHub environment approval) promotes an already-tested SHA: apply migrations to prod, then update `web-prod` and `worker-prod`. Rollback = redeploy the previous SHA.
- **Secrets:** env files on the VPS (`/opt/zenthor/env/{staging,prod}.env`, mode 600) written by the deploy workflow from GitHub environment secrets; never in the repo.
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
