# Progress

_Last updated: 12/12/2026_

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

## In progress
- T1.7 — Staging stack is live on the VPS; web and Caddy are healthy. Waiting for DNS A records and GitHub Actions.
- T1.8 — Design tokens, Archivo typography, palette guard, and `/dev/design` showcase are in progress.
- T1.10 — Route renames follow the design's navigation labels; legacy paths redirect permanently.
- T4.4 — Automated local acceptance is complete; live acceptance with the owner-provided test number remains pending.
- T4.5 — History import code and local acceptance are complete; live acceptance with the owner-provided test number remains pending.
- T4.6 — Outbound sender implementation, automated local checks, and fake-provider smoke are complete; live acceptance with the owner-provided test number remains pending.
- T4.7 — Conversas implementation and local verification are complete. WhatsApp read receipts are out of scope and remain a follow-up.
- T4.8 — Chat media implementation and local verification are complete; playback on a real phone remains pending without the owner-provided test number.
- T4.9 — Inventory gallery send and quick-reply composer/settings are implemented and locally verified.
- T4.10 — Conversation editing, inbox/AI controls, takeover, and the editable contact panel are implemented; contact-panel changes made by other users appear on the next load.

## Next
- T1.9 — Shared design-system components for Phase 1B.

## Blockers / waiting on the owner
| Item | Needed for | Status |
|---|---|---|
| Supabase account access (2 projects, São Paulo; production on Pro plan for backups) | T1.7, T11.4 | Partially resolved: staging project `zenthor-crm-staging` (`hpsqkcpljqrixylxevmy`) created in `sa-east-1` under Free org "Zenthor Staging" with public sign-ups disabled; production org "Zenthor Produção" remains on Free and must be upgraded to Pro before T11.4. |
| VPS, domain, and DNS | T1.7, T4.3+, T11.2 | Hostinger VPS is provisioned; `crm.zenthorev.com.br` and `staging.crm.zenthorev.com.br` use Registro.br for DNS and DNSSEC. DNS A records are not live. Pushes to `main` deploy staging only; production requires `workflow_dispatch` from `main` because required environment reviewers are unavailable on the GitHub plan. |
| OpenAI API key (or approval of another LLM provider) | T8.2+ | Asked |
| Test WhatsApp number + someone to scan the QR code | T4.3/T4.4 live acceptance | Required; waiting on the owner |
| Sentry DSN (optional) | T11.1 | Asked |
| Initial users (names, emails, roles) | T1.7 | Asked |

Work continues locally (local Supabase + fake WhatsApp/LLM providers) while these are pending.
