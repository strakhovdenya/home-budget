# HB-028 — Single-entry card balance and suggested monthly allocation

**Status:** Done · **Owner Accepted:** 2026-12-06 (independent ZIP review **APPROVED 0/0/0/0**).  
**GitHub Issue:** [#34](https://github.com/strakhovdenya/home-budget/issues/34) · **Priority:** P1 · **Phase:** post-MVP usability (Phase 2 follow-up)  
**Dependencies:** `HB-017`, `HB-019.1` (both Done / Owner Accepted).  
**Normative sources:** [AGENTS.md](../../AGENTS.md), [BUSINESS_RULES.md](../BUSINESS_RULES.md) (`BR-01`, `BR-02`, `BR-05`, `BR-11`), [DECISIONS.md](../DECISIONS.md) (`D40–D44`, `D62`), [ADR0001](../adr/0001-checkpoints-and-allocations.md), [ADR0002](../adr/0002-month-closing-and-corrections.md), [ADR0003](../adr/0003-daily-forecast-and-liquidity.md), [hb-017-update-budget.md](hb-017-update-budget.md), [hb-019-1-budget-update-ux.md](hb-019-1-budget-update-ux.md).  
**Scenario specification:** [hb-028-single-entry-allocation-ux.md](../../tests/scenarios/phase-01/hb-028-single-entry-allocation-ux.md).

---

## 1. Goal and Non-Goals

### Goal
During routine card checks in the current Europe/Berlin calendar month, let the owner enter the actual card balance **once** while the form invisibly fills the current-month allocation row—adding **zero** new buttons, checkboxes, or persistent mode banners in the ordinary flow—while preserving manual/multi-month/transition control, `reloadBase` safety, and fixing the date-sensitive fixture bug at lines 44 and 69 of [tests/integration/update-budget.test.ts](../../tests/integration/update-budget.test.ts).

### Non-Goals
- No changes to financial formulas (`D36`, `F = A - R - S`, `sum(A) = B >= 0`, `A >= 0`), integer-cent `bigint` representation, or Europe/Berlin date semantics.
- No changes to DB schema, Drizzle migrations, Auth.js/allowlist, `H/K` historical selection, `server-only` readers/writers, or the atomic write protocol.
- No automatic saving, automatic transition selection (`FRESH_START` / `CARRY` / `DEFER`), implicit `REUSE_CONFIRMED`, or `localStorage` draft persistence.
- No `restore-auto` controls/disclosure/consent, separate `freshStartApply` button, or persistent status captions cluttering mobile/desktop forms.
- No changes to `tests/fixtures/budget-update.ts` or unrelated existing tests.

---

## 2. Architecture & Modified Files

### Feature & Locale Files
1. [src/features/budget-updates/presentation.ts](../../src/features/budget-updates/presentation.ts):
   - Track `manualVectorEdited: boolean` (user edited allocation amount/period or added/removed row) and `autoBlockedByReload: boolean` (incompatible server base on `reloadBase`) on `UpdateForm`—**no** separate `allocationMode` toggle state.
   - Pure helpers: `hasUnresolvedPast`, `isValidCurrentMonthObservedDate`, `isAutoEligibleSeed`, `parseBalanceEuroOrNull`, `syncAllocationsWithBalance`, `computeFreshStartSuggestion`, `reconcileFormAfterReload`.
   - `makeBudgetCommand` validates `!form.reuse` `balance` (`FormInputError('balance')`) before `allocations`.
   - **Removed:** `RestoreAutoPlan`, `inspectRestoreAuto`, `restoreAutoTargetAllocations`, `FreshStartSuggestion.READY.matchesCurrent`.
2. [src/features/budget-updates/update-budget-screen.tsx](../../src/features/budget-updates/update-budget-screen.tsx):
   - Wire `changeBalance`, `changeObservedDate`, `updateManualAllocations`, `selectTransitionMode`, and `reload` using the unified auto-calculation rule without `restore-auto`, `freshStartApply`, `freshStartNotice`/`keepFreshStartNotice`, or `allocationModeMessage`.
   - Render only rare conditional exception messages: `autoModePausedInvalid` (when auto-calc active & `balance` invalid), `freshStartInsufficientFuture` (when `FRESH_START` auto-calc & `0 <= B < futureSum`), and `reloadAutoPaused` (after incompatible `reloadBase`).
3. [src/shared/i18n/messages/{ru,de,en}.json](../../src/shared/i18n/messages/en.json):
   - Keep only 3 symmetric exception keys (`autoModePausedInvalid`, `freshStartInsufficientFuture`, `reloadAutoPaused`) under `budgetUpdate`; remove the 11 redundant keys (`autoModeActive`, `manualModeActive`, `restoreAuto*`, `freshStartSuggested`, `freshStartApply`).
4. [tests/integration/update-budget.test.ts](../../tests/integration/update-budget.test.ts#L44-L69): pass `calendar.target` explicitly at lines 44 and 69.
5. [tests/hb028-single-entry.test.tsx](../../tests/hb028-single-entry.test.tsx): updated test suite for simplified UX.

### Unchanged Supporting Files
- [budget-draft-provider.tsx](../../src/features/budget-updates/budget-draft-provider.tsx) (clean reopen vs dirty/navigation protection), Server Actions, editors/review adapters, and domain packages remain untouched.

---

## 3. Exact Behavioral Rules

Let `currentMonth = seed.today.slice(0, 7)`.

### 3.1 Single Latch vs Temporary Non-Applicability
- **Permanent opt-out in the current draft (`manualVectorEdited = true` or `autoBlockedByReload = true`):**
  1. User actually modifies `allocation-{i}` or `period-{i}` via `onChange`, or clicks `addMonth` / `remove`. Focus, click, hover, and text selection **never** trigger `manualVectorEdited`.
  2. `reloadBase` receives an incompatible server `seed` (changed month, incompatible `mode === ''` eligibility/structure, or changed future rows in `FRESH_START`) -> sets `autoBlockedByReload = true` without overwriting draft inputs.
- **Temporary non-applicability (does NOT set `manualVectorEdited`):**
  - `form.reuse === true`, `form.mode === 'CARRY' || form.mode === 'DEFER'`, `!isValidCurrentMonthObservedDate(form.observedDate, seed.today)` (including out-of-month, incomplete, invalid, or future dates via `parseBerlinDate`), `form.mode === '' && !isAutoEligibleSeed(seed)`, invalid/incomplete/negative `balance`, or `FRESH_START` with `B < futureSum`.
  - While temporarily paused, existing `form.allocations` are not overwritten by `balance` or unrelated changes; if valid conditions are present again without `manualVectorEdited` / `autoBlockedByReload`, auto-calculation resumes cleanly.
- **Clean form reopen:** When a draft completes or is reopened clean, `openBudgetSession` calls `initialForm(seed)` (`manualVectorEdited: false`, `autoBlockedByReload: false`), re-evaluating auto-fill applicability automatically.

### 3.2 Ordinary Auto-Fill (`form.mode === ''`)
When `!form.manualVectorEdited && !form.autoBlockedByReload && !form.reuse && isValidCurrentMonthObservedDate(form.observedDate, seed.today) && isAutoEligibleSeed(seed)`:
- Valid `B >= 0n` (including `0`, RU/DE/EN decimals, and equal `B`) syncs only the `currentMonth` row to `euro(cents)` while keeping past `0.00` rows intact and resetting `vectorConfirmed: false`. Equal `B` with `reuse === false` remains `ACTUAL_CHECK` (`BR-01`).
- Empty, incomplete, invalid, or negative `balance` clears only `currentMonth` to `''` (never `'0.00'`) and shows `autoModePausedInvalid` until valid input returns.

### 3.3 Unified `FRESH_START` Auto-Calculation (`D41–D44`, `BR-05`)
When `form.mode === 'FRESH_START'` and `!form.manualVectorEdited && !form.autoBlockedByReload && !form.reuse && isValidCurrentMonthObservedDate(form.observedDate, seed.today)`:
- Explicit selection of `FRESH_START` (via `startFresh` or `mode` select) keeps/sets `reuse = false` and, if valid `B >= futureSum`, populates `{ past: 0.00, current: euro(B - futureSum), future: unchanged }` with `vectorConfirmed: false`. If `B` is invalid or `B < futureSum` on switch, existing allocations stay unchanged (no negative or fabricated amounts).
- Subsequent `balance` edits while `form.mode === 'FRESH_START'` and `!form.manualVectorEdited` continue updating `{ past: 0.00, current: euro(B - futureSum), future: unchanged }` automatically on `B >= futureSum`; on invalid `B` or `B < futureSum`, only `currentMonth` clears to `''` (preserving `past`/`future` and keeping `!manualVectorEdited`) and shows `freshStartInsufficientFuture` when `0 <= B < futureSum` so valid `B >= futureSum` resumes smoothly.
- If `manualVectorEdited` was already `true` before or after choosing `FRESH_START` (e.g., `D-07`/`D-15`), `FRESH_START` **never** overwrites the user's vector.
- All existing financial consents remain unchecked (`false`) and mandatory.

### 3.4 `reloadBase` Safety
When `reload()` loads `nextSeed`:
- Retain all user draft inputs (`balance`, `observedDate`, `allocations`, `edits`, `mode`, `source`, `reuse`, `reason`, `manualVectorEdited`), clear `reviewed` and all consent checkboxes.
- Check compatibility between `seed` and `nextSeed`: same `today.slice(0, 7)`, same `mode === ''` auto-eligibility & structure (or same `future` allocations when `mode === 'FRESH_START'`). If incompatible while auto-calc was not yet permanently disabled, set `autoBlockedByReload = true` and surface `reloadAutoPaused`.

---

## 4. Acceptance Criteria (5)

1. **Single-entry invisible auto-fill (`BR-01`, `BR-02`):** Clean eligible forms (`empty`, single current month, or current month + past `0.00` rows) automatically sync valid `balance` edits (including `0` and equal `B` -> `ACTUAL_CHECK`) into current month while adding **zero** new buttons, checkboxes, or permanent mode captions.
2. **Focus/click/hover safety & permanent manual vector lock:** Focus, click, hover, and text selection do not disable auto-fill; actual manual changes to allocation amount/period or adding/removing rows lock `manualVectorEdited = true` until draft completion, while clean reopen re-evaluates eligibility.
3. **Temporary pauses & validation order:** Invalid/negative `balance` clears current month to `''` and resumes on valid input; `makeBudgetCommand` validates `!form.reuse` `balance` before `allocations`; invalid/future/out-of-month `observedDate` (`parseBerlinDate`), `reuse`, and `CARRY`/`DEFER` skip auto-calc temporarily without setting `manualVectorEdited`.
4. **Unified `FRESH_START` sync (`D41–D44`, `BR-05`):** Explicit `FRESH_START` follows valid `B >= sum(future)` (`{ past: 0, current: B - future, future }`) while `!manualVectorEdited`, never overwrites manually edited vectors, avoids negative/synthetic amounts when `B < futureSum`, and keeps all mandatory consents unchecked.
5. **UI simplification, `reloadBase` & scope isolation:** No `restore-auto` or `freshStartApply` controls/code remain; incompatible `reloadBase` preserves user draft inputs and blocks stale auto-overwrite; `tests/integration/update-budget.test.ts` lines 44 & 69 pass `calendar.target`; D62 mobile `320px` and desktop `1280px` pass cleanly across RU/DE/EN & light/dark without touching domain formulas, DB, auth, or history.

---

## 5. Seven Verification Test Groups
1. Routine, empty, equal `B` (`ACTUAL_CHECK`), zero `B`, past `0.00` preservation, RU/DE/EN decimals, zero extra buttons/checkboxes/captions (`HB28-S01`..`HB28-S03`).
2. Incomplete/invalid/negative `balance` clearing current month to `''`, `balance` focus/order validation, automatic resumption (`HB28-S04`).
3. Focus/click/hover/select preservation vs manual amount/period edit, add/remove row, `reuse = true` lock (`HB28-S05`).
4. `parseBerlinDate` current-month valid dates, incomplete/future date pause & recovery, out-of-month date pause without false manual lock (`HB28-S06`).
5. Unified `FRESH_START` auto-follow across `balance` updates, `B < futureSum` protection, prior/subsequent manual edit protection (`D-07`/`D-15`), `CARRY`/`DEFER`/consent isolation (`HB28-S07`).
6. Clean form reopen, dirty draft navigation preservation, incompatible `reloadBase` draft safety + `autoBlockedByReload`, `UNKNOWN`/replay safety (`HB28-S08`).
7. Integration (`tests/integration/update-budget.test.ts` lines 44 & 69), Docker Finance E2E (`D-00`..`D-15`), Finance Gate (`check-finance-coverage`), and D62 UI QA on `320px` mobile & `1280px` desktop (`HB28-S09`).
