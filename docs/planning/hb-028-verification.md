# HB-028 Verification Report (Issue #34 — Final Target Corrections)

**Task:** `HB-028` · **GitHub Issue:** [#34](https://github.com/strakhovdenya/home-budget/issues/34)  
**Branch:** `feat/issue-34-hb-028-single-entry-allocation` (uncommitted working tree, ready for independent ZIP review)  
**Status:** Finalized for PR/merge (`Done` / Owner Accepted 2026-12-06 after independent ChatGPT ZIP review **APPROVED 0/0/0/0**; Issue `#34` closed via PR squash merge upon CI PASS).

---

## 1. Summary of Scope & Changed Files

| File | Rationale | Diff Scope |
|---|---|---|
| [docs/TASKS.md](../TASKS.md#L384-L387) | Registered `HB-028 -> #34` as `In progress`. | `+7 / -0` |
| [tests/finance/coverage.json](../../tests/finance/coverage.json) | Refreshed `docs/TASKS.md` SHA-256 (`2e55b84bc5ffa1dd463d1856f6921bccc6d4ac1a3402e414742e3eeb2df33c35`) without altering Finance Gate logic. | `+1 / -1` |
| [docs/planning/hb-028-single-entry-allocation-ux.md](hb-028-single-entry-allocation-ux.md) | Updated planning spec for invisible auto-fill, unified `FRESH_START`, and single-latch manual edit model. | New untracked |
| [tests/scenarios/phase-01/hb-028-single-entry-allocation-ux.md](../../tests/scenarios/phase-01/hb-028-single-entry-allocation-ux.md) | Updated scenarios (`HB28-S01`..`HB28-S09`). | New untracked |
| [src/features/budget-updates/presentation.ts](../../src/features/budget-updates/presentation.ts) | Single-latch model (`manualVectorEdited`, `autoBlockedByReload`), pure helpers (`hasUnresolvedPast`, `isValidCurrentMonthObservedDate`, `isAutoEligibleSeed`, `parseBalanceEuroOrNull`, `canAutoSyncForm`, `syncAllocationsWithBalance`, `computeFreshStartSuggestion`, `syncAllocationsForDraft`, `samePeriodAmounts`, `reconcileFormAfterReload`), and `!form.reuse` `balance` before `allocations` validation. **M1 fix:** `reconcileFormAfterReload` now blocks stale auto-fill across month rollover, unresolved changes, multi-month->single-month shifts, and `CARRY`/`DEFER`/paused server changes without altering `manualVectorEdited`. | `+282 / -7` |
| [src/features/budget-updates/update-budget-screen.tsx](../../src/features/budget-updates/update-budget-screen.tsx) | Unified `applyWithOptionalAutoSync` across `changeBalance`, `changeObservedDate`, `changeReuse`, and non-`FRESH_START` `selectTransitionMode` recovery (**M2 fix**); zero extra buttons, checkboxes, or permanent mode captions in ordinary flow; conditional invalid-balance notice hidden on clean empty load. | `+228 / -23` |
| [src/shared/i18n/messages/ru.json](../../src/shared/i18n/messages/ru.json), [de.json](../../src/shared/i18n/messages/de.json), [en.json](../../src/shared/i18n/messages/en.json) | Only 3 symmetric conditional exception keys (`autoModePausedInvalid`, `freshStartInsufficientFuture`, `reloadAutoPaused`); 11 redundant keys removed. | `+4 / -1` per locale |
| [tests/integration/update-budget.test.ts](../../tests/integration/update-budget.test.ts#L44-L69) | Authorized date-sensitive fix passing explicit `calendar.target` at lines 44 and 69 without touching `tests/fixtures/budget-update.ts` or formatting untouched lines. | `+2 / -2` |
| [tests/hb028-single-entry.test.tsx](../../tests/hb028-single-entry.test.tsx) | 10 tests (`HB28-S01`..`HB28-S08`, RU/DE/EN parametrized) covering invisible auto-fill, zero extra controls, focus/click/hover/select preservation, real manual edit lock, **M2** `CARRY`->`''` & `reuse`->`false` recovery, **M1** multi-month->single-month & `CARRY` month-rollover `reloadBase` blocks, unified `FRESH_START`, and clean reopen. | New untracked (`10` tests) |
| [docs/planning/hb-028-verification.md](hb-028-verification.md) | This verification report. | New untracked |

**Untouched / Preserved Boundaries:** Domain formulas (`src/domain/**`), DB schema & migrations (`drizzle/**`, `src/infrastructure/**`), Auth/Allowlist, `tests/fixtures/budget-update.ts`, `src/features/budget-updates/budget-draft-provider.tsx`, and Server Actions (`src/app/update-budget/**`).

---

## 2. Verification Results (Executed After Final M1/M2 Code Edit)

> **Reporting discipline:** Targeted suites below are reported strictly with their exact scope and must **not** be read as a full unfiltered `pnpm.cmd test` pass or a standalone multi-TZ Finance Gate pass.

| Check | Exact Command | Scope & Result | Notes |
|---|---|---|---|
| **Docs & Skills Gate** | `python scripts/check_agent_docs.py` | **PASS** (`exit 0`): `Bootstrap documentation OK: 22 core files, 10 Codex skills, architecture JSON.` | Re-run after this report update as well. |
| **ESLint (src + touched tests)** | `pnpm.cmd exec eslint src tests/hb028-single-entry.test.tsx tests/integration/update-budget.test.ts --max-warnings=0` | **PASS** (`exit 0`, 0 warnings) | Clean-snapshot `lint-D` below also executes full `eslint . --max-warnings=0`. |
| **TypeScript (`tsc`)** | `pnpm.cmd exec tsc -p ".../scratch/tsconfig.check.json" --noEmit` | **PASS** (`exit 0`) | Scratch tsconfig extends root `tsconfig.json` excluding untracked host `tmp/`. |
| **Targeted Vitest Subset (13 files)** | `pnpm.cmd exec vitest run --maxWorkers=2 --testTimeout=20000 tests/hb028-single-entry.test.tsx tests/update-budget.test.tsx tests/budget-draft-lifecycle.test.tsx tests/management-ui.test.tsx tests/i18n.test.ts tests/architecture.test.ts tests/finance-coverage.test.ts tests/analytics-corrections-ui.test.tsx tests/budget-update-boundary.test.ts tests/budget-update-planning.test.ts tests/hb017-budget-boundary.test.ts tests/execute-update.test.ts tests/updates-validation.test.ts` | **PASS (Targeted Subset Only)** (`13 files, 201/201 tests`: `10/10` in `tests/hb028-single-entry.test.tsx`, `99/99` in `tests/finance-coverage.test.ts`) | `tests/finance-coverage.test.ts` proves manifest/hash/CLI-contract assertions inside Vitest, not a standalone multi-TZ `check-finance-coverage.mjs` run; `20000ms` timeout used under host `tmp/`. |
| **Targeted PostgreSQL Integration Subset (2 files)** | `pnpm.cmd exec vitest run --config vitest.integration.config.ts tests/integration/update-budget.test.ts tests/integration/budget-update-read-only.test.ts` (disposable `postgres:18` `127.0.0.1:55432`) | **PASS (Targeted Subset Only)** (`2 files, 31/31 tests`: `27/27` `update-budget.test.ts`, `4/4` `budget-update-read-only.test.ts`) | Earlier pre-M1/M2 run of full `pnpm.cmd test:integration` passed `18/18 files, 559/559 tests`. |
| **Docker Finance E2E + Clean Snapshot Build** | `node --import tsx scripts/e2e/finance-run.ts` | **PASS** (`HB21 D PASS`: `lint-D`, `next-typegen`, `typecheck`, `own-next-build`, `D-00`..`D-15` Playwright + PG18 scenarios) | Clean snapshot without host `tmp/`. |
| **D62 Practical UI QA** | Synthetic Playwright script `d62-qa.mjs` against `next dev` + disposable `postgres:18` | **PASS**: `desktop-1280-en-light` (`width=scrollWidth=1280`), `mobile-320-ru-dark` (`width=scrollWidth=320`), `mobile-320-de-light` (`width=scrollWidth=320`); `clipped=[]`, `offenders=[]`, `hasRawKeys=false`, `errors=[]`. | Zero layout overflow or extra HB-028 controls on desktop or `320px` mobile. |

### Explicit `NOT EXECUTED` / Full-Gate Disclaimers
- **Full Unfiltered Host Unit Run (`pnpm.cmd test`):** **NOT EXECUTED / NOT PASSED** as a complete suite on this Windows host due to pre-existing untracked `tmp/` archives (containing intentional syntax-error hook fixtures and nested tsconfigs), Windows symlink `EPERM` without Developer Mode in `tests/finance-fingerprint.test.ts`, and Git Bash sandbox constraint in `tests/tooling/codex-quality-hooks.test.mjs`. Clean-snapshot `lint-D`, `next-typegen`, `typecheck`, and `own-next-build` passed inside Docker (`finance-run.ts`).
- **Standalone Multi-TZ Finance Gate (`TZ=UTC` / `TZ=America/Los_Angeles` `node scripts/check-finance-coverage.mjs`):** **NOT EXECUTED** standalone on the final diff; only `tests/finance-coverage.test.ts` (`99/99`) and Docker `finance-run.ts` (`D-00`..`D-15`) executed.
- **Full 18-file `pnpm.cmd test:integration` after M1/M2:** Prior UX-simplification run passed `18/18 files (559/559)`; post-M1/M2 re-run covered the 2 directly affected integration files (`31/31`) plus all 17 E2E scenarios in `finance-run.ts`.
- **Full `pnpm.cmd test:e2e` (`scripts/e2e/run.ts`):** **NOT EXECUTED** outside `finance-run.ts` (`D-00`..`D-15`) and `d62-qa.mjs`.
- **Next.js `16.4.3` advisory:** `next dev` displayed the upstream security-upgrade prompt once before continuing cleanly on retry; dependencies were intentionally left untouched.

---

## 3. Self-Assessment
Both review findings (**M1** in `reconcileFormAfterReload` and **M2** in `selectTransitionMode`/`changeReuse` recovery) are verified and fixed cleanly without adding UI controls, altering financial formulas, or touching untouched files. Ready for repeat independent ZIP review prior to owner approval, commit, PR, or `Done`.
