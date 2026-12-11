# Progress

_Last updated: 11/12/2026_

## Done
- T0.1 — Planning docs (`ARCHITECTURE.md`, `DATA_MODEL.md`, `PLAN.md`, `DECISIONS.md`).

## In progress
- Phase 1 — Foundation (T1.1 monorepo + CI next).

## Next
- T1.2 Supabase schema base + RLS harness, T1.3 auth, T1.4 app shell, T1.5–T1.6 settings.

## Blockers / waiting on the owner
| Item | Needed for | Status |
|---|---|---|
| Supabase access: staging project in a Free org, production project in a Pro org (both São Paulo) | T1.7, T11.4 | Asked |
| São Paulo VPS for web + worker (min 2 vCPU / 2 GB RAM + swap / 40 GB; 4 GB recommended) — cloud account or SSH access | T1.7, T4.3+, T11.2 | Asked |
| Domain + DNS access (`crm.<domain>`, `staging.crm.<domain>`) for Caddy HTTPS | T1.7 | Asked |
| GitHub Actions not starting on the private repo (startup_failure) — check Actions settings/billing | CI, deploys | Asked |
| OpenAI API key (or approval of another LLM provider) | T8.2+ | Asked |
| Test WhatsApp number + someone to scan the QR code | T4.3+ (staging) | Asked |
| Sentry DSN (optional) | T11.1 | Asked |
| Initial users (names, emails, roles) | T1.7 | Asked |

Work continues locally (local Supabase + fake WhatsApp/LLM providers) while these are pending.
