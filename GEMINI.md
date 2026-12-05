# Home Budget — Antigravity Guide

> **Normative rules:** [AGENTS.md](./AGENTS.md) remains the primary source for product principles, financial invariants, scope discipline, and Codex compatibility. Do not duplicate its contents; read it alongside this project map.

## Tech Stack
- **App & UI:** Next.js `16.4.3` (App Router, `next.config.ts` sets `agentRules: false`), React `19.3.1`, TypeScript `6.0.3` (`strict: true`, `ES2020`, `@/* -> ./src/*`), `@mui/material` `9.5.0`, Emotion `11.14.x`, `next-intl` `4.14.9` (`RU` default / `DE` / `EN`, no URL locale prefix, `light`/`dark`/`system` themes).
- **Auth & Persistence:** `next-auth` `5.0.0-beta.32` (Google OAuth + email allowlist), `drizzle-orm` `0.45.4` + `pg` `8.23.1` (PostgreSQL / Neon).
- **Testing & Tooling:** `vitest` `5.0.5`, `@playwright/test` `1.65.0`, `eslint` `10.14.0` (flat config), `pnpm@12.16.1`, Node `^22.13.0 || ^24.0.0 || >=26.0.0`.

## Architecture & Layer Boundaries
Enforced by [docs/architecture.json](./docs/architecture.json) and `tests/architecture.test.ts`:
- **Dependency direction:** `app` → `features` → `domain` → `shared-pure`; `infrastructure` → `domain` + `shared-pure`.
- **Purity rules:** `src/domain/**` and `src/shared/pure/**` must never import `react`, `react-dom`, `next`, `@mui/*`, `@emotion/*`, `drizzle-orm`, or `next-intl`. Root `src/shared` barrels are forbidden.

## Key Directories
- `src/app/` — App Router routes (`/`, `/login`, `/onboarding`, `/update-budget`, `/obligations`, `/savings`, `/months`, `/history`, `/analytics`, `/settings`, `/api/auth`), boundary adapters, Server Actions.
- `src/domain/` — Pure domain logic (`money`, `periods`, `checkpoints`, `updates`, `budget-update`, `obligations`, `savings`, `transitions`, `forecast`, `closing`, `history`, `management`, `onboarding`, `recurring`, `analytics`).
- `src/features/` — Application use cases and feature UI.
- `src/infrastructure/` — `auth/` (Auth.js + allowlist), `db/` (Drizzle repositories, `owner/account FOR UPDATE` transactions).
- `src/shared/` — Strictly split into `pure/`, `ui/`, `i18n/`.
- `drizzle/` — SQL migrations `0000`..`0005`.
- `docs/` — Specs (`PRD.md`, `BUSINESS_RULES.md`, `ARCHITECTURE.md`, `DATA_MODEL.md`, `DECISIONS.md`, `TASKS.md`, `conventions.md`, `PROJECT_CONFIG.md`, `OPEN_QUESTIONS.md`, `adr/`, `planning/`).
- `tests/` — Unit/component (`tests/*.test.ts(x)`), scenario specs (`tests/scenarios/phase-01/`), PostgreSQL integration (`tests/integration/`), Playwright (`tests/*-e2e/`), tooling (`tests/tooling/`), type checks (`tests/types/`).
- `scripts/` — `check-finance-coverage.mjs`, `check_agent_docs.py`, `db-migrate.ts`, `e2e/`, `codex-quality/`, `production-init/`.

## Verification Commands
On Windows PowerShell use `pnpm.cmd` if `.ps1` execution is blocked.

| Command | Scope |
|---|---|
| `pnpm lint` | `eslint . --max-warnings=0` |
| `pnpm typecheck` | `next typegen && tsc --noEmit` |
| `pnpm test` | Vitest unit/component/architecture suite (no DB required) |
| `pnpm build` | `next build` production build |
| `pnpm db:generate` / `pnpm db:migrate` | Drizzle schema generation / migration (requires Postgres) |
| `pnpm test:integration` | `vitest run --config vitest.integration.config.ts` (requires isolated Postgres) |
| `pnpm test:e2e` | `node --import tsx scripts/e2e/run.ts` (Playwright) |
| `node --test --test-reporter=tap tests/tooling/codex-quality-hooks.test.mjs` | Codex quality-hook tests |
| `node scripts/check-finance-coverage.mjs` | CI finance scenario coverage gate (`TZ=UTC` & `TZ=America/Los_Angeles`) |
| `python3 scripts/check_agent_docs.py` | Docs & `.agents/skills/` CI validation |

## Antigravity Customizations
- **Rules:** `.agent/rules/` (`antigravity-guardrails.md`, `diff-review-and-quality.md`, `gh-cli-operations.md`).
- **Issue Skills:** `.agent/skills/plan-issue/SKILL.md` (`/plan-issue`) and `.agent/skills/do-issue/SKILL.md` (`/do-issue`).
- **Shared Codex/Repo Skills:** `.agents/skills/` (kept intact for Codex & CI compatibility).
- **`gh` CLI on Windows:** Run `gh` commands with `BypassSandbox: true` (sandbox blocks `%APPDATA%\GitHub CLI\config.yml` and network).
