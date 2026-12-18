# Frontend ownership

The owner, working with Claude Code, owns the UI layer: components, visual styles, page JSX/CSS, and design tokens. Devin owns data access, server actions and APIs, the worker, WhatsApp, AI, database migrations, CI, and deployment.

When a backend feature needs UI, keep the UI integration minimal and use existing components. Do not restyle surrounding screens as part of backend work.

## Directory map

### UI-owned

- `apps/web/src/components/**`
- The UI markup in `apps/web/src/app/**/page.tsx`, `layout.tsx`, and `loading.tsx`
- `apps/web/src/app/globals.css` and its design tokens
- `/dev/ui`
- `docs/UI_GUIDELINES.md` and `docs/design/**`
- UI scripts: `apps/web/scripts/ui-shots.mjs` and `apps/web/scripts/check-ui-tokens.mjs`

### Backend-owned

- `supabase/**`, `packages/**`, and `apps/worker/**`
- Server-action files under `apps/web/src/app/**` (including `*actions.ts`), route handlers (`route.ts`), and `apps/web/src/middleware.ts`
- `apps/web/src/lib/**` data and server modules
- `deploy/**` and `.github/**`

### Shared contract

- Change server-action signatures, return types, or loader data shapes only with a note in the PR.
- UI copy in `apps/web/src/lib/i18n/pt-BR.ts` is UI-owned. Backend work may add keys, but should not rewrite existing copy.

## Workflow

Use small PRs branched from the latest `main`; do not stack PRs. CI must be green before merge.
