# Implementation plan — Zenthor EV CRM

Each task = one small PR. Order is the execution order. "AC" = acceptance criteria. Requirement IDs refer to `BRIEFING.md`. Phase order follows the brief's suggestion, with two adjustments recorded in `DECISIONS.md` (D-16): basic Settings move into Foundation, and staging deployment is set up as soon as credentials exist (not at the end). Hosting follows D-18/D-19 (single São Paulo VPS, no Vercel).

Every PR: updates `docs/PROGRESS.md`, adds/updates tests for business rules it touches, passes CI.

## Phase 0 — Planning
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T0.1 | Architecture, data model, plan, progress, decisions docs | §1.1 | Docs merged; every requirement ID of §5–9 appears in this plan (see coverage table at the end). |

## Phase 1 — Foundation
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T1.1 | pnpm monorepo (`apps/web` Next.js 15 + Tailwind + shadcn/ui, `packages/core`; `packages/db` is created in T1.2), ESLint/Prettier/TS strict, Vitest, `.env.example`, README (local setup), GitHub Actions CI: lint, typecheck, unit tests, build | §1.2 | `pnpm i && pnpm dev` shows a page; CI green on PR. |
| T1.2 | `packages/db` scaffold; Supabase local (`supabase/config.toml`), first migration: `roles`, `permissions`, `role_permissions`, `profiles`, helper functions (`has_permission`, `current_role_key`), `audit_log` + generic trigger, `updated_at` trigger; pgTAP test harness; CI job runs `supabase start` + `supabase test db` | §6, NFR-23 | pgTAP tests prove each role's permissions; CI runs DB tests. |
| T1.3 | Auth: `/login` (pt-BR), middleware route protection, logout, profile bootstrap via the trigger implemented in T1.2, `scripts/create-admin.ts` | §6 | Unauthenticated users are redirected to `/login`; inactive users cannot sign in. |
| T1.4 | App shell: sidebar navigation (Meu dia, Conversas, Pipeline, Contatos, Agenda, Listas, Estoque, Dashboard, Agente IA, Configurações) filtered by permission, top bar (user, WhatsApp status placeholder, notifications placeholder), pt-BR dictionary; reuse the existing date, currency, and zoned-day helpers in `@zenthor/core` from T1.1 (superseded visually by T1.10) | brief header, §6 | Seller does not see admin-only menu items; dates render DD/MM/YYYY in America/Sao_Paulo. |
| T1.5 | Settings › Loja: store info, opening hours, holidays (tables + RLS + UI); Settings › Usuários: list, invite/create user, change role, deactivate (admin only) | SET-01, SET-02, AI-30 (data) | Admin edits store info and hours; seller gets RLS error trying to edit; admin creates a seller who can log in. |
| T1.6 | Settings › Pipeline: stages (rename/reorder/add custom, system stages protected), lost reasons + recovery delays, tags, source details; seed migration with brief §8 defaults | SET-04, SET-07, PIPE-01 (config), CONT-03 (config), §8 | Defaults present after `supabase db reset`; deleting a system stage is refused. |
| T1.7 | Staging deployment on the VPS: Supabase staging project (Free org), web + worker images, Docker Compose + Caddy, deploy workflow from GitHub Actions, migrations applied from the VPS (D-33); `restart: unless-stopped` | §1.2 | Staging web is healthy; public sign-ups are disabled in hosted Supabase projects; deploy workflow applies migrations and restarts the worker after fatal exits. |

## Phase 1B — Design system + app shell

From here on every screen is built against `docs/UI_GUIDELINES.md` and its image in `docs/design/`; each UI PR shows screenshots of the implemented screens and the design image for comparison.

| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T1.8 | Design tokens: guide §1 colors as CSS variables + Tailwind v4 `@theme` colors with exact names (`marinho`, `verde`, `texto2`, `fio`, `fundo`, `faixa`, `branco`, `alerta`, `atencao`); Archivo via `next/font/google` (400/500/600/700) as the only font family; type scale (page title, section title, body, label, meta, KPI), spacing scale, radii (card 12, control 8, tag 6, modal 16), floating shadow, modal backdrop; replace the shadcn default palette | UI §1, §1.4 | Dev-only `/dev/design` renders every token; a test fails on off-palette hex colors or other font families in `apps/web/src`. |
| T1.9 | Shared components per guide §3 and `00-componentes.png`: Button (primary/secondary), Tag, Avatar (26/36/40/52/60), Chip, SegmentedControl, Toggle, ConversationRow, LeadCard, KpiCard, ProgressBar, Table, Modal (with info strip), plus Input/Select/Textarea/RadioCard; gallery on `/dev/design` | UI §3 | Gallery screenshot matches `00-componentes.png`; unit tests cover variants and accessible roles. |
| T1.10 | App layout: 88 px `marinho` left sidebar (symbol, Conversas, Contatos, Pipeline, Agenda, Tarefas, Estoque, Painel, IA; bottom Ajustes + avatar menu with logout), permission filtering, active state per guide; reusable sub-nav column layout (IA, Ajustes, Contatos); content on `fundo`; WhatsApp status indicator in sidebar; restyle login; usable at 1280 px | UI §2, §6 | Screenshots at 1440 and 1280 px; seller does not see admin items. |
| T1.11 | Restyle built screens: Ajustes with sub-nav (Loja, Usuários, Pipeline, Motivos de perda, Etiquetas, Origens, WhatsApp = screen 12), Estoque (screen 9, tabs Modelos/Arquivos with Arquivos placeholder), model page (screen 10: −/+ steppers with last change, per-color upload drop zone JPG/PNG ≤ 10 MB with auto-resize, drag to reorder, first = main), Contatos list (screen 6 base list; saved lists in T9.1) | UI §4 (screens 6, 9, 10, 12), INV-03 | PR shows each implemented screen next to its design image. |

## Phase 2 — Inventory
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T2.1 | Schema: `products`, `product_variants`, `product_media`, `stock_movements` + triggers (movement log, back-in-stock job hook, price permission) + RLS + pgTAP | INV-01, INV-02, INV-05 | Seller cannot change price/quantity; every quantity change logs before/after/actor. |
| T2.2 | Inventory UI: model list (stock per color badges), model form with all INV-01 fields, color variants with quantities, stock history tab | INV-01, INV-02, INV-05 | Manager creates ZTX with white 5 / gray 3; history shows changes. |
| T2.3 | Gallery: upload photos per model and per color to Storage (private, signed URLs), reorder, delete; reusable `<MediaPicker>` component | INV-03 | Photos visible per color; picker component used later by chat. |

## Phase 3 — Contacts
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T3.1 | Schema: `contacts`, `contact_tags`, `activities`, `sales`, `can_see_contact()`, reassign guard trigger, activity triggers + RLS + pgTAP | CONT-01, CONT-02, CONT-03, CONT-05, §6 | Seller sees own + unassigned only; reassigning requires manager. |
| T3.2 | Contacts UI: list with filters (stage, assignee, source, model, city, tag, opt-out), create/edit form, contact page with inline edit and activity timeline | CONT-01, CONT-02, CONT-03, CONT-05 | Filters work; edits produce timeline entries with who/when. |
| T3.3 | CSV export of current filter (server-side, RLS-scoped, UTF-8 BOM for Excel) | CONT-06 | Seller export contains only visible contacts. |

## Phase 4 — WhatsApp connector + Chat
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T4.1 | `apps/worker` scaffold: config, Dockerfile, advisory-lock singleton, heartbeat, `jobs` table + claim/retry lib, `ChannelProvider` interface + `FakeChannelProvider`, structured logging | NFR-07, NFR-04 (lib) | Unit tests for job claim/retry/idempotency; worker runs locally against local Supabase. |
| T4.2 | Schema: `channels`, `channel_auth_state`, `channel_commands`, `conversations`, `messages`, `quick_replies`; triggers (conversation preview/unread, first response time, NOTIFY) + RLS + pgTAP | NFR-03, CHAT-03 (data), DASH-02 (data) | Seller cannot read messages of other sellers' contacts. |
| T4.3 | `BaileysProvider` (pinned version): QR flow, auth state in DB, auto-reconnect, status, commands; Settings › WhatsApp page with live QR + status; top-bar status badge | CHAT-01, SET-03, NFR-01, NFR-02, NFR-06, NFR-08 | With the **test number**: scan QR, restart container, still connected without new QR. |
| T4.4 | Inbound pipeline: normalise events → `messages`, contact/conversation upsert (new contact → stage "Novo lead"), ad referral capture, delivery/read receipts, `media.download` job → Storage | NFR-03, NFR-05, CONT-04, PIPE-06 (part), CHAT-04 (inbound) | Inbound text/image/audio/video/doc/location appear in DB with media in Storage. |
| T4.5 | History sync import (idempotent upsert, 1:1 chats only, contacts imported outside the pipeline — D-13) | CHAT-02 | Linking test number imports existing chats; re-sync creates no duplicates. |
| T4.6 | Outbound sender: queue claim, immediate send for humans, pacing gate (typing + delay) for AI/automation, retries with back-off, idempotency by message id, status updates | NFR-04, MSG-16, CHAT-05 (backend), AI-26 (gate) | Killing the worker mid-send never produces duplicates; failed messages become `failed`. |
| T4.7 | Chat UI: conversation list (search name/phone/text, filters unread/assignee/stage/source, unread counters), thread with newest-first pagination, Realtime updates, optimistic send with sending/sent/delivered/read ticks and retry, typing indicator — screen 01 | CHAT-03, CHAT-05, NFR-10, NFR-11, NFR-12 | Two browsers: message appears in both instantly; scroll loads older messages. |
| T4.8 | Media in chat: render all types, send multiple photos at once, video, documents, upload progress bar, voice-note recorder (Opus/OGG), location display — screen 01 | CHAT-04, CHAT-07, CHAT-09 | Send 5 photos in one action; voice note plays on phone. |
| T4.9 | Send from inventory gallery (no re-upload, reuses Storage object); quick replies with "/" picker and `{name}`/`{model}`/`{store_name}` variables + Settings › Respostas rápidas — screen 01 | CHAT-08, CHAT-10, SET-06 | Typing "/" lists replies; variables resolved in preview. |
| T4.10 | Edit sent message within WhatsApp window; contact side panel (fields, stage, assignee, tags, quick actions placeholders wired in later phases); move conversation to "Outros" inbox and back; pause/resume AI with an "IA pausada" pill and "Devolver à IA" action — screen 01 | CHAT-06, CHAT-11, CHAT-12, CHAT-13 | Edited message updates on phone; moved conversation leaves pipeline views; pausing and resuming AI updates the conversation state. |
| T4.11 | Saved files library: `saved_files` schema + RLS (manager/admin write) + private Storage; Estoque › Arquivos tab (screen 11: category chips, table, "IA pode enviar" toggle, sends this month, row menu); composer picker popover (screen 1b: tabs, model filter, photos grouped by model + color with stock, multi-select, out-of-stock faded, "Enviar com legenda do modelo" / "Enviar N fotos") | CHAT-14, INV-03 | Seller can send but cannot upload/delete; out-of-stock photos are faded; AI tools later see only `ai_can_send` files. |

## Phase 5 — Pipeline
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T5.1 | DB functions `move_contact_stage`, `mark_lost` (reason-specific fields and editable recovery date), `mark_won` (sale details + stock −1); terminal-stage guards, sales only through `mark_won`, and stage action RPC wiring + pgTAP — screens 02, 02b, 02c | PIPE-04, PIPE-05, CONT-05, INV-05 | Tests: lost without reason fails; reason fields and recovery date are saved; won records sale details and decrements the right color. |
| T5.2 | Kanban: two phases, drag-and-drop, cards (name, channel, last message, time in stage, assignee/IA, model, unread), filters (assignee, source, model, tag), Lost dialog, Won dialog (value, model, color) — screen 03 | PIPE-01, PIPE-02, PIPE-03, PIPE-04, PIPE-05 | Drag to "Perdido" forces reason dialog; board updates live. |
| T5.3 | Reassign (manager+), side-panel quick actions won/lost wired, stage history in timeline — screens 02, 02b, 02c | §6, CHAT-11, CONT-05 | Seller cannot reassign (UI hidden + RLS refuses). |

## Phase 6 — Visits, calendar, tasks
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T6.1 | `packages/core`: opening-hours utilities and visit-confirmation planner (MSG-01, MSG-02, MSG-04); M6 off by default with per-visit toggle and global default in Settings (D-37); DB functions `schedule_visit`, `reschedule_visit`, `cancel_visit`, `mark_visit_attended`, `mark_visit_no_show` (atomic) + tests | VIS-01, VIS-02, VIS-03, MSG-01, MSG-02, MSG-04 | Tests: same-day visit → no M5; M6 follows per-visit/global defaults; reschedule cancels old messages and creates new; no-show creates reschedule task and cancels confirmations. |
| T6.2 | Agenda: day/week/month views, filter by seller, visit dialog (from chat panel, pipeline card, calendar), status colors, attended/no-show buttons; Saturday closes after 12:00 per store hours — screen 07 | VIS-04, VIS-01, VIS-02, VIS-03, CHAT-11 | Scheduling from chat moves card to "Visita agendada" and shows on calendar; status colors and Saturday hours match the store settings. |
| T6.3 | Tasks CRUD (all TASK-02 fields), "Meu dia" (today's visits, follow-ups, recovery, other; overdue highlighted), "open with suggested message" → chat composer pre-filled; suggested messages are fixed templates with variables (MSG-18) — screen 08 | TASK-01, TASK-02, TASK-03, MSG-18 | Clicking a task with suggested text opens chat with it pre-filled and not sent. |

## Phase 7 — Automated messages and cadences
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T7.1 | Scheduler loop sending M5/M6 from `scheduled_messages`, re-checking at send time: opt-out, paused, lead messaged on visit day (MSG-03), opening hours (MSG-11), daily cap / 4 h gap except M6 (MSG-12); M6 off by default with per-visit toggle and global default in Settings (D-37); `packages/core` rule engine + exhaustive unit tests; Settings › Mensagens automáticas (text, timing, on/off) | M5, M6, MSG-03, MSG-11, MSG-12, MSG-14, MSG-15, MSG-17, SET-05 | Each rule has a unit test; disabling M5 in Settings prevents sending; M6 obeys both defaults and per-visit choice. |
| T7.2 | Assisted-send tasks: M7 post-visit (next day if not won), M8 no-show, M9 negotiation cadence 1/3/7 days (`cadence_runs`), stop on reply (MSG-10), auto-lost after the configured delay from the later of the final-step due time and task creation (MSG-13); stale cadence anchors go to recovery lists; pause automations per contact (MSG-15); suggested messages are fixed templates with variables, never AI-generated (MSG-18); cadence settings UI | M7, M8, M9, MSG-10, MSG-13, MSG-15, MSG-18, SET-05, SET-06 | Tests: reply stops cadence; no reply → lost after configured delay; tasks are not duplicated by repeated ticks; suggested messages never use AI generation. |

## Phase 8 — AI agent
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T8.1 | Agente IA › Configurações: blocks AI-31…38 (store info reused from SET-01), global on/off, round-robin pool and order, "IA informa preços" setting (D-40) — screen 05 | AI-30…AI-38, AI-42, SET-08 | Admin-only; changes audited; price behavior is configurable and defaults off. |
| T8.2 | `packages/ai`: `LlmProvider` + OpenAI implementation, prompt builder, tools (inventory, photos, catalog, update_contact, schedule_visit, handoff), output post-processor (split into short messages, forbidden terms, no fillers), conversation memory; log every OpenAI call to `ai_usage_events` with purpose, model, tokens or audio seconds and cost (DASH-11, D-39); one "AI may act" guard before every LLM call (D-35) with tests; scripted fake LLM tests | AI-01…AI-04, AI-14, AI-22…AI-25, INV-04, DASH-11 | Tests: zero-stock color never offered; "financiamento" never sent; long reply split; known fields not asked again; no LLM call after takeover. |
| T8.3 | Test chat (simulated lead, no WhatsApp) + AI turn log viewer (input, output, tools, handoff reason) — screen 05 | AI-40, AI-41 | Admin chats with the agent using saved settings; each turn appears in the log. |
| T8.4 | Live runtime in worker: trigger + debounce, image understanding, auto-transcription only while AI handles; on-demand "Transcrever áudio" after takeover (D-36), transcript stored and usage logged in `ai_usage_events`; typing/pacing, "IA" pseudo-assignee and stage "IA atendendo", global switch and per-conversation pause respected | AI-20, AI-21, AI-26, AI-42, AI-43, CHAT-12, PIPE-06, M1, M2 | With test number: send a voice note and a scooter photo, AI answers sensibly in short messages; after takeover, transcription is on demand. |
| T8.5 | Handoff: `handoff_contact()` (round-robin, Sales phase, notification), incomplete-qualification flag, AI-13 and AI-14 enforcement; AI visit scheduling with city rules and store address/hours; no AI-generated summary | AI-05, AI-06, AI-10…AI-14, M3, M4, VIS-01 | Tests: text mentioning transfer without tool call still hands off; other-city lead is not pushed to visit; handoff has no AI-generated summary. |

## Phase 9 — Lost-lead recovery and lists
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T9.1 | Saved lists: filter builder (lost reason, date range, model, city, source, assignee, tag, stage), `list_contacts()` (dynamic, excludes opt-out), CSV export — screen 06 | LIST-01, LIST-05, MSG-14, NFR-20 | Opted-out contact never appears; list updates when data changes. |
| T9.2 | Recovery task after reason delay (M10); back-in-stock: preserve the generic `inventory.back_in_stock` variant event, then select contacts with `lost_back_in_stock_alert = true`, matching `lost_variant_id`, and current `lost` stage before notifying or creating tasks (M11) | LIST-02, LIST-03, M10, M11 | Tests for both triggers, idempotent; the event remains generic and its existing pgTAP stays unchanged. |
| T9.3 | Assisted send to a list: pick list + template, step through conversations with pre-filled resolved message, user clicks send each time, skip/next — screen 06 | LIST-04 | No message is sent without a click; opted-out contacts excluded. |

## Phase 10 — Dashboard
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T10.1 | Metric SQL functions (security invoker) + pgTAP with fixture data: sources, first response time (median/avg), stage conversion, attendance rate, losses by reason/model, per-seller, AI performance | DASH-01…DASH-04, DASH-07…DASH-10 | Seller calling functions gets only own numbers. |
| T10.2 | Dashboard UI with date-range filter, monthly target editor (manager+), sales vs target, reverse-funnel forecast (`packages/core` + tests) — screen 04 | DASH-05, DASH-06, DASH-10 | Forecast math unit-tested; seller sees own dashboard only. |
| T10.3 | CRM costs card (admin only, screen 4): monthly AI cost from `ai_usage_events` by purpose, budget bar (default US$ 30), alert to admins at 80% (once per month), fixed costs; Settings › Custos (fixed costs, USD→BRL rate, budget) | DASH-11, SET-09 | Non-admins cannot read cost data (RLS); 80% alert fires once; cost math is unit-tested. |

## Phase 11 — Hardening and production
| Task | Scope | Req IDs | AC |
|---|---|---|---|
| T11.1 | Sentry (web + worker), worker `/health`, "Sistema" admin page (heartbeats, queue depth, WhatsApp status), disconnect alerts by email + in-app | NFR-22, NFR-02 | Simulated disconnect >5 min alerts admins. |
| T11.2 | VPS provisioning and hardening runbook (`docs/runbooks/vps.md`), production compose profile and deploy hardening (staging stack built in T1.7) | NFR-06, §1.2 | Worker redeploys from CI without new QR scan. |
| T11.3 | Backups (Supabase daily + weekly `pg_dump` action), performance pass with 50k seeded messages (indexes, query plans), LGPD anonymise contact action | NFR-21, NFR-12, NFR-20 | Chat list and thread load < 1 s on seeded data. |
| T11.4 | Production environment (Supabase prod on Pro, web + worker prod containers on the same VPS) — deploy manually with `workflow_dispatch` from `main`; **real number linked only after explicit approval** | §13.4, NFR-08 | Production deployed and documented via manual dispatch from `main`; real number not linked until approved. |
| T11.5 | Staging end-to-end run of the Definition-of-done scenario, final README/runbook | §13.3 | Inbound → AI → handoff → visit → confirmations → attended → won → dashboard verified on staging. |

## Requirement coverage

| Requirement | Task(s) |
|---|---|
| CHAT-01 | T4.3 |
| CHAT-02 | T4.5 |
| CHAT-03 | T4.2, T4.7 |
| CHAT-04 | T4.4, T4.8 |
| CHAT-05 | T4.6, T4.7 |
| CHAT-06 | T4.10 |
| CHAT-07 | T4.8 |
| CHAT-08 | T2.3, T4.9 |
| CHAT-09 | T4.8 |
| CHAT-10 | T4.9 |
| CHAT-11 | T4.10, T5.3, T6.2 |
| CHAT-12 | T4.10, T8.4 |
| CHAT-13 | T4.10 |
| CHAT-14 | T4.11 |
| CONT-01…03 | T3.1, T3.2 (CONT-03 config in T1.6) |
| CONT-04 | T4.4 |
| CONT-05 | T3.1, T3.2, T5.1, T5.3 |
| CONT-06 | T3.3 |
| PIPE-01 | T1.6, T5.2 |
| PIPE-02, PIPE-03 | T5.2 |
| PIPE-04, PIPE-05 | T5.1, T5.2 |
| PIPE-06 | T4.4, T8.4 |
| VIS-01…03 | T6.1, T6.2 (AI path T8.5) |
| VIS-04 | T6.2 |
| TASK-01…03 | T6.3 |
| LIST-01, LIST-05 | T9.1 |
| LIST-02, LIST-03 | T9.2 (hook in T2.1) |
| LIST-04 | T9.3 |
| INV-01, INV-02, INV-05 | T2.1, T2.2 |
| INV-03 | T2.3 |
| INV-04 | T8.2 |
| AI-01…AI-04 | T8.2 |
| AI-05, AI-06 | T8.5 |
| AI-10…AI-13 | T8.5 |
| AI-14 | T8.2, T8.5 |
| AI-20, AI-21 | T8.4 |
| AI-22…AI-25 | T8.2 |
| AI-26 | T4.6, T8.4 |
| AI-30…AI-38 | T8.1 (AI-30 data in T1.5) |
| AI-40, AI-41 | T8.3 |
| AI-42 | T8.1, T8.4 |
| AI-43 | T8.4 |
| DASH-01…04, DASH-07…09 | T10.1 |
| DASH-05, DASH-06 | T10.2 |
| DASH-10 | T10.1, T10.2 |
| DASH-11 | T8.2 (data), T10.3 |
| SET-01, SET-02 | T1.5 |
| SET-03 | T4.3 |
| SET-04, SET-07 | T1.6 |
| SET-05 | T7.1, T7.2 |
| SET-06 | T4.9, T7.2 |
| SET-08 | T8.1 |
| SET-09 | T10.3 |
| M1, M2 | T8.4 |
| M3, M4 | T8.5 (M3 human path T6.2) |
| M5, M6 | T7.1 |
| M7, M8, M9 | T7.2 |
| M10, M11 | T9.2 |
| MSG-01, MSG-02, MSG-04 | T6.1 |
| MSG-03, MSG-11, MSG-12 | T7.1 |
| MSG-10, MSG-13 | T7.2 |
| MSG-14 | T7.1, T9.1 |
| MSG-15 | T7.1, T7.2 |
| MSG-16 | T4.6 |
| MSG-17 | T7.1 |
| MSG-18 | T6.3, T7.2 |
| UI guide | T1.8–T1.11 |
| NFR-01, NFR-02 | T4.3, T11.1 |
| NFR-03 | T4.2, T4.4 |
| NFR-04 | T4.1, T4.6 |
| NFR-05 | T4.4 |
| NFR-06 | T4.3, T11.2 |
| NFR-07 | T4.1 |
| NFR-08 | T4.3, T11.4 |
| NFR-10, NFR-11 | T4.7 |
| NFR-12 | T4.7, T11.3 |
| NFR-20 | T9.1, T11.3 (RLS throughout) |
| NFR-21 | T11.3 |
| NFR-22 | T11.1 |
| NFR-23 | T1.2 (+ triggers in each schema task) |
