# HB-028 — Single-entry card balance and suggested monthly allocation (scenarios)

**Status:** Done · **Owner Accepted:** 2026-12-06 (independent ZIP review **APPROVED 0/0/0/0**).  
**Traceability:** [Issue #34](https://github.com/strakhovdenya/home-budget/issues/34), [Plan](../../../docs/planning/hb-028-single-entry-allocation-ux.md), `BR-01`, `BR-02`, `BR-05`, `BR-11`, `D40–D44`, `D62`, `ADR0001–0003`.  
**Conventions:** Synthetic EUR cents only (`bigint` / canonical cent strings); Europe/Berlin calendar dates; zero automatic financial writes or inferred transitions; zero added controls in the ordinary flow.

---

## Scenarios

### HB28-S01 — Empty owned account enters balance once and syncs current month
- **GIVEN:** Existing owned account with `today = 2026-12-06` (`currentMonth = 2026-12`), `bank = null`, `allocations = []`, `obligations = []`, `savings = []`.
- **WHEN:** User opens `/update-budget` and enters `balance = "500"` (or `"500,00"` in `de`/`ru`, `"500.00"` in `en`), keeping `observedDate = 2026-12-06`.
- **THEN:**
  - Zero extra HB-028 buttons, checkboxes, or mode status paragraphs appear on screen.
  - Visible editable allocation row `period-0 = "2026-12"` updates immediately to `"500.00"`.
  - After checking `vectorConsent` and running `preview` -> `confirm`, server saves `B = 50000`, `A = { 2026-12: 50000 }`, `R = 0`, `S = 0`, `F = 50000`.
- **Negative assertions:** No financial write on typing or `preview`; no unconfirmed `500.00` in dashboard before `confirm`.

### HB28-S02 — Ordinary single current month with changed, equal, and explicit zero B
- **GIVEN:** `today = 2026-12-06`, last checkpoint `2026-12-01` with `B = 50000`, `A = { 2026-12: 50000 }`, unpaid `O = 20000` (`2026-12`), active `S = 5000` (`2026-12`).
- **WHEN:**
  1. User changes `balance` to `"420,50"` (`ru`/`de`) -> `allocation-0` updates to `"420.50"`.
  2. User explicitly enters `"0"` (or `"0,00"`) -> `allocation-0` updates to `"0.00"`.
  3. User enters `"500.00"` (equal to previous `B = 50000`) with `reuse = false`.
- **THEN:**
  - Submitting equal `B = 50000` sends `ACTUAL_CHECK` (`checkpoint` non-null, `observedDate = 2026-12-06`), creating a new real checkpoint (`BR-01`) rather than implicit `REUSE_CONFIRMED`.
  - Reserves (`R = 20000`) and savings (`S = 5000`) stay intact with zero automatic card debit (`F = -25000` when `B = 0`, `F = 25000` when `B = 50000`).
- **Negative assertions:** Equal `B` never suppresses a checkpoint when `reuse = false`; explicit `"0"` is accepted and never treated as missing/`UNKNOWN`.

### HB28-S03 — Past zero rows retained while current month auto-syncs invisibly
- **GIVEN:** `today = 2026-12-06`, post-transition state `B = 80000`, `A = { 2026-11: 0, 2026-12: 80000 }`, unpaid `O = 20000` (`2026-12`), no future allocations, no unresolved past funding.
- **WHEN:** User opens `/update-budget` and enters `balance = "750.00"`.
- **THEN:**
  - Row `2026-11` (`allocation-0`) stays `"0.00"` untouched; row `2026-12` (`allocation-1`) updates to `"750.00"`.
  - `sum(A) = 75000 = B`, `F[2026-12] = 55000`.
- **Negative assertions:** Past `2026-11` zero row is not deleted; no transition mode is triggered or requested; no extra status caption is rendered.

### HB28-S04 — Incomplete, invalid, or negative balance clears current month and focuses `balance`
- **GIVEN:** `today = 2026-12-06`, `A = { 2026-11: 0, 2026-12: 50000 }` (`!manualVectorEdited`, `!reuse`).
- **WHEN:** User enters `""`, `"12."`, `"-10"`, `"1,000"`, or `"abc"` into `balance` and clicks `preview`.
- **THEN:**
  - `2026-12` (`allocation-1`) clears immediately to `""` (never `"0.00"`), while `2026-11` stays `"0.00"`.
  - Concise helper `autoModePausedInvalid` explains why `2026-12` cleared (`autoModePausedInvalid` disappears as soon as valid `balance` returns).
  - Because `makeBudgetCommand` validates `!form.reuse` `balance` before `allocations`, clicking `preview` throws `FormInputError('balance')`, focuses `balance`, and sends no preview request.
  - Typing `"610.25"` resumes auto-sync immediately and sets `2026-12` to `"610.25"`.
- **Negative assertions:** Invalid input never writes `"0.00"` into `allocation`, never focuses `allocation-1`, and never permanently locks `manualVectorEdited`.

### HB28-S05 — Focus/click/hover/selection stay auto; real allocation edits & `reuse` prevent overwrites
- **GIVEN:** `today = 2026-12-06`, `B = 50000`, `A = { 2026-12: 50000 }`.
- **Branch (a) — Focus/click/hover/selection (not an edit):** User clicks, tabs/focuses, hovers, and selects text inside `allocation-0` and `period-0` without changing values, then edits `balance` to `"525.00"`. Auto-fill **remains active** and updates `allocation-0` to `"525.00"`.
- **Branch (b) — Edit amount:** User edits `allocation-0` to `"400.00"` -> `manualVectorEdited = true`. Subsequent `balance = "600.00"` preserves `"400.00"`; `preview` reports exact gap `20000` cents (`€200.00`) and focuses `allocation-0`.
- **Branch (c) — Edit period or add/remove row:** User edits `period-0` or clicks `addMonth` / `remove` -> `manualVectorEdited = true`; later `balance` edits leave vector untouched.
- **Branch (d) — `reuse = true`:** User checks `reuse = true` -> `balance` becomes `disabled` (`seed.bank.balanceCents = 50000`), and date changes do not overwrite allocations. Because `!manualVectorEdited` if no allocation was edited, unchecking `reuse` without manual edits does not hold a permanent lock.
- **Negative assertions:** Zero `restoreAuto` buttons exist; no manual allocation edit is ever overwritten later in the same draft.

### HB28-S06 — `parseBerlinDate` temporary date pause vs out-of-month check
- **GIVEN:** `today = 2026-12-06`, `B = 50000`, `A = { 2026-12: 50000 }`, `!manualVectorEdited`.
- **WHEN:**
  1. User edits `observedDate` to `"2026-12-04"` (`<= today` in `2026-12`) and `balance` to `"510.00"`.
  2. User enters incomplete/invalid/future date (`""`, `"2026-12"`, `"2026-12-99"`, `"2026-12-15"`).
  3. User enters out-of-month `"2026-11-28"` and changes `balance` to `"480.00"`.
  4. User changes `observedDate` back to `"2026-12-06"` (having NOT edited allocations manually), vs repeating step 3–4 after editing `allocation-0` to `"300.00"`.
- **THEN:**
  - Step 1 updates `2026-12` to `"510.00"` and resets `orderAcknowledged`.
  - Step 2 pauses auto-sync (`preview` rejects `observedDate` via `FormInputError('observedDate')`) without permanently setting `manualVectorEdited`.
  - Step 3 pauses auto-sync while out-of-month: `2026-12` stays `"510.00"`, not overwritten by `"480.00"`.
  - Step 4: If user edited `allocation-0` to `"300.00"` (`manualVectorEdited = true`), returning `observedDate` leaves `"300.00"` untouched; if user made zero allocation edits, returning to `2026-12-06` makes current-month calculation eligible again (`"480.00"`).
- **Negative assertions:** Invalid/future dates never pass prefix checks; manual allocation edits are never overwritten upon returning `observedDate`.

### HB28-S07 — Unified `FRESH_START` calculation with preserved future and manual protection
- **GIVEN:** `today = 2026-12-06`, `B = 100000`, `A = { 2026-11: 40000, 2026-12: 50000, 2027-01: 10000 }`, unpaid `O = 20000` funded in `2026-11`.
- **WHEN & THEN:**
  1. Opening form leaves `A` untouched (`seed` has unresolved past & future allocations -> ordinary `mode === ''` cannot auto-fill).
  2. User explicitly selects `FRESH_START` with `balance = "800.00"` (`!manualVectorEdited`): `A` updates immediately to `{ 2026-11: 0.00, 2026-12: 700.00, 2027-01: 100.00 }` (`current = B - sum(future)`), `2027-01` untouched, all consents (`vectorConfirmed`, `fundingConfirmed`, `nonCarryConfirmed`, `futureConfirmed`) remain `false`, and **no** separate `freshStartApply` button or info banner appears.
  3. User updates `balance` to `"950.00"` (still `!manualVectorEdited`): `A` automatically follows to `{ 2026-11: 0.00, 2026-12: 850.00, 2027-01: 100.00 }` (`vectorConfirmed` resets to `false`).
  4. User types `"50.00"` (`5000 < futureSum 10000`): `currentMonth` clears to `""` (never negative `"-50.00"` and never touches `2027-01: 100.00`), shows `freshStartInsufficientFuture`; typing `"400.00"` resumes `{ 2026-11: 0.00, 2026-12: 300.00, 2027-01: 100.00 }`.
  5. User edits `2026-12` manually (either **after** selecting `FRESH_START` or **before** clicking `FRESH_START` as in `D-07`/`D-15`): `manualVectorEdited = true` locks the vector against any further `FRESH_START` or `balance` overwrite.
  6. Switching `mode` to `CARRY`/`DEFER` or back to `""` on an ineligible seed pauses auto-calc (`mode` restriction).
- **Negative assertions:** No transition preselected; no automatic `fundingConfirmed`/`nonCarryConfirmed`; no `freshStartApply` button.

### HB28-S08 — Clean form reopen, dirty navigation, `reloadBase` safety, and `UNKNOWN`/replay
- **GIVEN:** Session opens on `2026-11-30` with `A = { 2026-11: 50000 }` (`!manualVectorEdited`). User types `balance = "620.00"` (`2026-11` -> `"620.00"`), checks `vectorConfirmed`.
- **WHEN:** Server advances to `2026-12-01` (or adds future/unresolved allocations), `preview`/`confirm` hits `STALE_REVISION`, and user clicks `reloadBase`.
- **THEN:**
  - User draft (`balance = "620.00"`, `2026-11: "620.00"`) is retained verbatim, `reviewed` and all consents are cleared, and `autoBlockedByReload` flips to `true` with `reloadAutoPaused` notice so subsequent `balance` edits (`"650.00"`) do **not** overwrite the draft over changed server state.
  - When the draft finishes and a new clean form opens (`openBudgetSession`), `manualVectorEdited` and `autoBlockedByReload` reset to `false` and `isAutoEligibleSeed` is re-evaluated cleanly.
  - Dirty draft navigation protection (`BudgetDraftProvider`) and `COMMIT_OUTCOME_UNKNOWN` original-`requestId` status/replay remain intact.

### HB28-S09 — Integration, Finance E2E (`D-00`..`D-15`), and Mobile `320px` D62 UI QA
- **GIVEN:** Isolated PostgreSQL 18 container + Playwright (`desktop 1280x800` EN light, `mobile 320x640` RU dark & DE light).
- **THEN:**
  - `tests/integration/update-budget.test.ts` lines 44 and 69 pass `calendar.target` and all 18 integration test files pass.
  - Clean-snapshot Docker `finance-run.ts` (`D-00`..`D-15`, including `D-07`/`D-15` manual-then-`FRESH_START`) passes.
  - D62 mobile `320px` routine screen renders with zero extra controls/captions, zero clipping (`clipped: []`), and zero horizontal overflow (`scrollWidth <= clientWidth`).
