# Progress

_Last updated: 23/12/2026_

## Done
- T0.1 — Planning docs (`ARCHITECTURE.md`, `DATA_MODEL.md`, `PLAN.md`, `DECISIONS.md`).
- T1.1 — Monorepo scaffold, shared core package, web app, and CI.
- T1.2 — Supabase base schema, role permissions, audit logging, and pgTAP tests.
- T1.3 — Authentication, protected login/home routes, and admin user creation.
- T1.4 — Permission-filtered app shell, navigation, and protected placeholder routes.
- T1.5 — Store settings, opening hours, holidays, and user management.
- T1.6 — Pipeline stages, lost reasons, tags, source details, and app settings.
- T2.1 — Inventory schema, stock movements, restock jobs, RLS, and pgTAP tests.
- T2.2 — Inventory model list, product forms, color variants, and stock history.
- T2.3 — Private inventory media storage, gallery uploads, and reusable media picker.
- Phase 2 — Inventory complete.
- T3.1 — Contacts, activities, sales, access rules, stock integration, and pgTAP tests.
- T3.2 — Contacts list, creation, editing, and activity timeline.
- T3.3 — CSV export of contacts using the current filters.
- Phase 3 — Contacts complete.
- T4.1 — Worker scaffold, Postgres job queue, and fake channel provider.
- T4.2 — Channel persistence, messaging schema, and seller-scoped RLS.
- T4.3 — WhatsApp connection settings, Baileys auth persistence, and status badge.
- T4.4 — Inbound WhatsApp ingestion and media Storage pipeline.
- T4.5 — Idempotent WhatsApp one-to-one history import, with fake-provider integration coverage.
- Sentry SDKs — Web, edge, client, and worker error capture with LGPD-focused scrubbing; the Sistema page and alerting remain in T11.1.
- T4.11 — Saved-files library, manager upload/edit/delete flows, mixed conversation picker, worker delivery for files and locations, and monthly send counts.
- Phase 4 — Conversation workflows are implemented and locally verified; live WhatsApp acceptance remains pending the owner-provided test number.
- T5.1 — Pipeline stage, lost, and won RPCs; guarded direct writes; sales creation through `mark_won`; stage action integration and pgTAP coverage. Moving a won contact out requires sale reversion; T6/T7 hooks remain deferred.
- Sales security — authenticated users cannot update sales; admins revert through `revert_sale`, and contact export is admin-only.
- T5.2 — Pipeline Kanban with filters, live updates, stage movement, and reusable Won/Lost dialogs.
- T5.3 — Contact record, business-stage stepper, outcome actions, filtered activity history, and sales/loss summaries.
- T6.1 — Visit and task schema, atomic visit lifecycle RPCs, M5 planning, opening-hours validation, RLS, and pgTAP coverage. M6 was removed by the owner on 2026-12-19; its column, RPC parameters, and enum value remain deprecated and ignored.
- Phase 5 — Pipeline and contact workflows complete.
- T6.2 — Agenda calendar, visit scheduling/details, confirmation, and contact/pipeline/conversation entry points; local acceptance and screenshots complete.
- T6.3 — Meu dia tasks, task CRUD and assisted send, contact-record task card, task activities, and pgTAP coverage.
- Phase 6 — Visits and tasks complete.
- T7.1 — Shared templates, automated-send rules, settings RPC/UI, worker scheduler, visit confirmation status, local acceptance, and screenshots complete.
- T7.2 — M7/M8/M9 assisted follow-ups, `cadence_runs`, `process_follow_ups` worker tick, stop on reply/pause/opt-out, auto-lost "Parou de responder", per-contact pause, settings UI, local acceptance, and screenshots complete.
- T8.1 — Typed AI settings schema, IA routes, forms and actions, local verification, screenshots, and fixture cleanup complete.
- T8.2 — Pure AI engine library, OpenAI provider, guarded usage recorder, prompt/tools/history, turn and usage logs, worker PostgreSQL recorders, and scripted tests complete; the web test chat was delivered in T8.3 and live worker wiring in T8.4.
- T8.3 — Admin-only simulated AI test chat, simulation annotations, and paginated AI turn/usage logs complete; live worker wiring was completed in T8.4.
- T8.5 — AI visit scheduling and handoff RPCs, round-robin assignment, notifications with an avatar-menu inbox, shared executor city rules, tests, and local screenshot complete; live worker wiring was completed in T8.4.
- AI rework PR 3 — Fixed reason-coded handoffs and store-hour closings, workshop routing, handoff details, available notifications, and seller response alerts.
- T8.4 — Debounced, guarded live AI replies in the worker, automatic audio transcription, private-image inputs, and on-demand conversation-thread transcription complete.
- Item H (part 1) — opt-in AI v2 runtime, prompt, conversation state, plan-aware logs, GPT-5 provider support, and DB-only `store_offering`.
- Item H (part 2) — deterministic eval harness for `gpt-4.1-mini` and `gpt-6-luna`, with `gpt-4.1-mini` as judge; smoke and full-matrix results are kept in ignored report files.
- T9.1 — Live saved lists with owner/share permissions, filter editing, exact contact counts, pagination, CSV export, and pgTAP coverage complete.
- T9.2 — M10 recovery tasks, M11 back-in-stock tasks and notifications, Meu dia grouping, inventory waiting notice, automation settings, and database/worker coverage complete.
- T9.3 — Saved-list assisted send with RLS-scoped preparation, page selection, sessionStorage run state, and explicit per-conversation sending complete.
- Phase 9 — Saved lists and assisted sending complete.
- T10.1 — Dashboard metrics SQL, monthly targets, pgTAP coverage, generated types, and documentation complete.
- T10.2 — Dashboard page, reverse-funnel forecast, monthly target editor, screenshot seed, and design comparisons complete.
- Dashboard seller conversion — sales divided by complete AI-handoff leads in the selected range; leads created by hand without an AI handoff are not qualified.
- T10.3 — Admin CRM cost summary and budget alert, Painel card, Ajustes › Custos management, notifications, and documentation complete.
- T11.1 — Postgres/pg_cron health monitoring, admin-only Sistema page, in-app outage and recovery notifications, tests, and runbook complete; email delivery is deferred under D-74.
- T11.2 — Compose hardening, staging promotion guard, UTC deploy history, history-based rollback, release retention, deployment CI checks, Baileys pin test, and documentation complete. Worker redeploys without a new QR scan are covered by DB-backed auth state (`channel_auth_state`, `auth-state.test.ts`) and graceful lock release; a live check remains once the test number is connected on staging.
- T11.3a — Admin-only LGPD contact anonymisation, transactional data cleanup, retryable media purge, inbox/pipeline exclusion, tests, screenshots, and runbooks complete.
- T11.3b — Weekly encrypted backups, successful local restore drill, seeded performance measurements, 100-ID batched loaders, and runbooks complete. The slower search RPC rewrite was removed.
- T11.3 — All substeps complete.
- DEMO-1 — Deployment marker, production demo-data safeguards, staging-only seed/removal functions, runbook, and worker/web outbound, automation, and AI protections complete.
- Conversas backend data — authenticated conversation-start RPC/action and selected-contact open-task data are implemented; UI wiring remains with the frontend owner.
- Frontend handoff — Windows staging setup and ownership boundaries: [LOCAL_DEV.md](LOCAL_DEV.md) and [FRONTEND_OWNERSHIP.md](FRONTEND_OWNERSHIP.md).
- Pipeline — São Paulo weekly visit count, monthly sales target, and open-card next actions complete.
- WhatsApp channel stats data layer — connection events, account type, history-sync progress, and the settings loader are complete; UI wiring remains with the frontend owner.

## In progress
- T1.7 — Staging stack is live on the VPS; web and Caddy are healthy. Waiting for DNS A records and GitHub Actions.
- T1.8 — Design tokens, Archivo typography, palette guard, and the admin-only `/dev/ui` gallery are in progress; `/dev/design` redirects there.
- T1.10 — Route renames follow the design's navigation labels; legacy paths redirect permanently.
- T4.4–T4.11 — Local implementation and automated acceptance are complete; real-phone checks remain pending the owner-provided test number.
- AI rework PR 1 — structured product specifications, AI inventory formatting, and the staging-only initial catalog seed.
- AI rework PR 2 — Structured qualification slots, validated one-retry replies, lineup photos, and turn-level reply diagnostics.

## Next
- T1.9 — Shared design-system components for Phase 1B.
- T11.4 — Complete the [production launch checklist](runbooks/production-launch.md) after the Owner finishes project and GitHub setup.

## UI Review 01

The blocking owner review is being addressed in small, screenshot-backed PRs. Tick scoped checklist items when implemented and verified; keep the overall review pending until all §3 items are complete.

### §3 acceptance checklist
- [ ] `/dev/ui` gallery exists and matches `00-componentes.png` and sections 1.2–1.4 — primitives and Sidebar item implemented; owner visual approval remains pending.
- [x] Logo renders on the sidebar and login page.
- [x] Sidebar matches §1.2 at 1440 × 900 and 1280 × 800, including keyboard focus and tooltips.
- [ ] No grey filled inputs, text below 12px, or full-width buttons inside tables — primitives done; remaining pages need an audit.
- [ ] Every save shows a toast; every list has an empty state and loading skeleton — primitives done; page wiring remains pending.
- [x] Default route is a built screen; unbuilt routes are hidden or have a proper placeholder.
- [x] Page layout §1.6 — shared padding, 960px left-aligned form containers, breadcrumbs, cards, and guarded sticky create footers.
- [x] WhatsApp banner §1.7 — one status-aware bar at the top of the app content.
- [x] Feedback states §1.8 — mutation toasts, route loading skeletons, and scoped empty states.
- [x] Accessibility baseline §1.10 — named icon controls, 32px targets, focus indicators, and secondary text sizing.
- [x] Contatos, Estoque, and every Ajustes page are reworked per §2.
- [ ] Every UI PR attaches before/after screenshots beside the matching design.

Sections 1 and 2 are complete; visual evidence remains local until staging is updated.

### Planned PRs
1. UI-0 — gallery, forced interaction states, Playwright visual checks, and token baseline.
2. UI-1a — production primitives.
3. UI-1b — sidebar, navigation, and logo.
4. UI-1c — page layout and disconnected banner.
5. UI-1d — feedback states and accessibility baseline.
6. [x] UI-2a — §2.1 login and §2.6 user menu.
7. [x] UI-2b — §2.2 Contatos list.
8. [x] §2.3 Novo contato and Novo modelo.
9. [x] UI-2d — §2.4 Estoque list.
10. [x] UI-2e — §2.5 Ajustes navigation, WhatsApp, and Loja.
11. [x] UI-2f — §2 Usuários.
12. [x] UI-2g — §2 Etapas do funil, Motivos de perda, Etiquetas, and Origens.

UI-0 screenshots use the local seed and remain local evidence until staging is updated.

## Blockers / waiting on the owner
| Item | Needed for | Status |
|---|---|---|
| Supabase account access (2 projects, São Paulo; production on Pro plan for backups) | T1.7, T11.4 | Partially resolved: staging project `zenthor-crm-staging` (`hpsqkcpljqrixylxevmy`) created in `sa-east-1` under Free org "Zenthor Staging" with public sign-ups disabled; production org "Zenthor Produção" remains on Free and must be upgraded to Pro before T11.4. |
| VPS, domain, and DNS | T1.7, T4.3+, T11.2 | Hostinger VPS is provisioned; `crm.zenthorev.com.br` and `staging.crm.zenthorev.com.br` use Registro.br for DNS and DNSSEC. DNS A records are not live. Pushes to `main` promote staging-validated commits to production with health checks, a latest-`main` gate, and automatic rollback; manual `workflow_dispatch` remains available. The GitHub `production` environment currently has no required reviewers or wait timer. |
| OpenAI API key (or approval of another LLM provider) | T8.2+ | Asked |
| Test WhatsApp number + someone to scan the QR code | T4.3/T4.4 live acceptance | Required; waiting on the owner |
| Sentry DSN (optional) | T11.1 | Asked |
| Email provider key | Email alerts | Deferred under D-74 until a provider key is available |
| Initial users (names, emails, roles) | T1.7 | Asked |

Work continues locally (local Supabase + fake WhatsApp/LLM providers) while these are pending.

AI settings cleanup: obsolete /ia routes and editable rules are removed, prompt rules and the 300-character limit are fixed in code, and visit cities remain available for SQL flows.

Product specifications can now be written through inventory actions when the spec-fields marker is present; submissions without it preserve existing values.

The deploy workflow retries its initial VPS SSH connection up to five times before copying a release; deployment itself remains single-shot.

Old release images are pruned after each successful deploy, while images for retained releases remain available for rollback.

AI replies no longer introduce Z-Thor unless the customer asks who is speaking; first replies greet customers without self-introduction.

Complete AI qualification now advances eligible contacts to Qualificado, while qualified handoffs preserve seller routing and later pipeline stages remain unchanged.

Admins can permanently delete contacts with APAGAR confirmation; unreverted sales restore stock, contact media is queued for purge, and usage-cost aggregates are retained without contact links.

Seller-authored product differentiators are stored separately from catalog copies and supplied to the AI only for models in its available-inventory context.

M9 can opt into AI-written follow-up drafts from the sales conversation; template fallback and seller-edited task text are preserved.

Admins can import uCars CSV contacts after WhatsApp history sync; matching handles Brazilian phone variants with or without the mobile ninth digit.
Sellers can reply to CRM messages with a same-conversation WhatsApp quote; the existing outbound worker sends the provider quote when available.

AI handoffs now route explicit disqualification reasons to a no-automation Desqualificado presales stage for seller review.

Pushes to `main` now deploy staging, gate production on staging health and the latest main SHA, build with production values, and roll back production when deployment or health checks fail; manual deploy and rollback actions remain available.

Disqualified handoffs no longer send AI closings; sellers can insert and edit a per-reason farewell template from the conversation bar.

Dashboard metrics now include qualification rate and seller response time after qualification, with seller-scoped breakdowns.

Admins can manage payment methods and their labels and rules; sales keep historical keys, while AI prompts and contact history use catalog labels.

Automatic stage destinations are owner-configurable per rule in Ajustes › Pipeline; inactive or invalid selections fall back to the existing active system stages, while fixed outcome transitions remain unchanged.

New-contact and AI-start presales destinations must remain before the active qualified stage; reordered configured stages fall back to the active defaults.

Pipeline cards show configurable time alerts for idle qualified leads and unanswered customer messages in sales, measured continuously over 24 hours.

Automatic messages can use ordered product and saved-file images; M5 queues them after its text, while task drafts preload M7–M11 images for seller review before sending.

AI v2 follows the owner-approved script `roteiro-ia-zenthor.md`: welcome plus name first, then name, model, city and a silent qualified handoff with the usage question; price with a known model hands off right away; lineups, chosen-model photos and visit replies are driven in code; products gain "Custo aproximado por carga (R$)" (seeded R$ 2).

The app shell now plays a seller-scoped Web Audio chime for recent moves into Qualificado, deduped by contact and stage-entry time.

Testar a IA now counts product-wide photos for a color, like the live worker, so code-driven lineups show 'Vitrine enviada (simulado)'.

AI replies are superseded when a newer inbound arrives during generation; superseded turns retain tool calls for conversation state, and a lineup counts as shown even with zero photos.
WhatsApp profile names are display-only for AI qualification; only customer-provided or seller-edited names satisfy the name slot.
Quick-reply shortcuts allow lowercase Portuguese accents and ç, with accent-insensitive lookup.
Price- or catalogue-triggered lineups send the offerable-model count before photos; no-photo lineups retain the model-list fallback.

Editable permission profiles support custom roles, metadata-backed permission cards, and permission-based gates; active admins receive every current and future permission.

Conversas message actions support timed status details, sender edits, 60-hour deletion with protected original retention, per-actor reactions, and forwarding that reuses source media paths.
Messages whose final WhatsApp revoke attempt fails are restored in the CRM with a content-free audit entry; the deleting seller receives an error toast, and reactions removed at deletion are not restored.
