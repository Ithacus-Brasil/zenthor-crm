# Zenthor EV CRM

Zenthor CRM is a customer relationship management system for Zenthor EV, an electric scooter and motorcycle store in Goiânia.
It brings WhatsApp conversations, inventory, sales workflows, and an AI assistant together in one application.

## Repository layout

| Path                | Purpose                                                       |
| ------------------- | ------------------------------------------------------------- |
| `apps/web`          | Next.js web application                                       |
| `packages/core`     | Shared TypeScript business rules and date/currency formatting |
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

The web app is available at <http://localhost:3000>. Supabase is not required for the initial scaffold.
Copy `.env.example` to `.env.local` and provide the required values when integrating Supabase and OpenAI.

## Scripts

| Command             | Purpose                                               |
| ------------------- | ----------------------------------------------------- |
| `pnpm dev`          | Start the web app                                     |
| `pnpm build`        | Build the web app                                     |
| `pnpm lint`         | Lint all workspaces                                   |
| `pnpm typecheck`    | Type-check all workspaces                             |
| `pnpm test`         | Run tests in all workspaces                           |
| `pnpm format`       | Format all workspaces and repository files            |
| `pnpm format:check` | Check formatting across the repository and workspaces |

## Environments

Staging / production — see [docs/ARCHITECTURE.md §8](docs/ARCHITECTURE.md#8-hosting-environments-deployment-d-03-d-07); details added in T1.7.
