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
| Supabase account access (2 projects, São Paulo; production on Pro plan for backups) | T1.7, T11.4 | Asked |
| Vercel account access | T1.7, T11.4 | Asked |
| São Paulo VM for the WhatsApp worker (cloud account or SSH access) | T4.3+, T11.2 | Asked |
| OpenAI API key (or approval of another LLM provider) | T8.2+ | Asked |
| Test WhatsApp number + someone to scan the QR code | T4.3+ (staging) | Asked |
| Sentry DSN (optional) | T11.1 | Asked |
| Initial users (names, emails, roles) | T1.7 | Asked |

Work continues locally (local Supabase + fake WhatsApp/LLM providers) while these are pending.
