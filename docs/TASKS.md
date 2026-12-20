# Home Budget — Task Backlog (Codex-ready)

**Source:** [PRD](PRD.md) → [business rules](BUSINESS_RULES.md) → [implementation plan](IMPLEMENTATION_PLAN.md) → these tasks.
**Current update (2026-11-17):** HB-022 is **Done / Owner Accepted** by [D63](DECISIONS.md#hb-022-owner-acceptance-and-gated-release--2026-11-17). Full acceptance is distinct from production release, which remains gated on exact-SHA CI, synthetic preview/staging and confirmed deployment safety. [D62](DECISIONS.md#practical-ui-qa--owner-2026-11-17) sets prospective Practical UI QA. The dated overview below is retained history, not the current HB-022 status.
**Status overview (2026-11-16):** HB-001..HB-019, HB-019.1, HB-019.2, HB-020 and HB-021 Done. Separate HB-019.2/HB-020 Owner Acceptance is recorded in [D59](DECISIONS.md#hb-0192-and-hb-020-separate-owner-acceptance--2026-11-16); HB-021 independent A–J approval and Owner Acceptance with explicit MVP exceptions remain [D58](DECISIONS.md#hb-021-owner-acceptance--2026-11-16). HB-022 remains Planned: [D60](DECISIONS.md#hb-022-approved-planning-and-ux--owner-2026-11-16) approves planning/UX only; P1–P4 implementation NOT AUTHORIZED. HB-019.1 independent repeat review APPROVED (0/0/0/0) and Owner Acceptance are recorded below. Accepted ADR0001..0003 remain normative. Per-task evidence and accepted exceptions are retained below.
**Conventions:** `HB-NNN` stable ID; owner-approved scoped follow-ups may use `HB-NNN.n` (for example HB-019.1); `Ready` = can start after prerequisites, `Planned` = not yet ready, `Blocked` = needs decision, `In progress`, `Review`, `Done`.
**Work policy:** one task / coherent PR at a time. Codex must not silently mark tasks complete. GitHub Issues optional later; add each issue URL beside the stable ID rather than duplicating tasks.

### Priority legend
P0 = indispensable for a correct first usable version; P1 = useful post-MVP; P2 = deferred functionality.

MVP owner scope decision D45 (2026-11-04): P0 baseline includes new HB-019.1 and promoted HB-020 (recurring templates plus first-run owned-account onboarding) before HB-021. This is **planning approval**, not implementation or publication authorization. The HB-019 independent-review/Owner-Acceptance prerequisite was satisfied on 2026-11-05; M3/M4 remain later.

Owner extension D46–D49 (2026-11-08): complete saved financial history is mandatory
MVP scope. After HB-019.1, HB-019.2 and HB-020 are independent prerequisites of
HB-021. The [finance-fingerprint technical stage](planning/finance-fingerprint-follow-up.md)
is also required before final HB-021 evidence; its implementation is not authorized
here and no extra HB ID is created. [Decisions](DECISIONS.md#saved-financial-history-and-evidence-scope--2026-11-08).

## M0 — Close domain gaps before implementation

### HB-001 · Formalize checkpoint-first full balance distributions
**Status:** Done · **Priority:** P0 · **Dependencies:** none · **Area:** domain/architecture
**Inputs:** [BR-01, BR-05, BR-09, BR-11](BUSINESS_RULES.md), [OPEN_QUESTIONS.md](OPEN_QUESTIONS.md), F-003/004/005/011/012/015.
**Deliverables:** ADR in `docs/adr/0001-checkpoints-and-allocations.md`; update data model if needed; new acceptance scenarios.
**Review artifacts:** [Accepted corrected ADR0001](adr/0001-checkpoints-and-allocations.md),[owner re-acceptance](DECISIONS.md#corrected-adr-0001-and-0002-re-acceptance--2026-11-01). Owner confirms repeated independent review of D32..D35 and resolution of all four findings. Done as documentation/scenarios;original acceptance/evidence retained below. Local documentary proof is recorded in the correction-regression document;no runtime success claimed.
**Acceptance:**
- Confirm actual balance and complete month distribution with exact sum, no required operations/categories/explanations or user suspense; allocation deltas are not inferred income/expenses.
- Preserve nonnegative actual-money allocations and optional split operation details without reposting cash or deriving primary allocations from them.
- Automatic month opening is separate from one-button confirmed transfer; same-bank redistribution/transfer preserves full earmarks and history without a fake checkpoint.
- Optional PDF/gross-flow reconciliation explains bank changes without altering confirmed balance/distribution or requiring detail for ordinary work.
- Deterministic synthetic cases cover incomplete-data closing without a last-day checkpoint; HB-002 owns history/closing detail, HB-003 final forecast/liquidity edge.

**Archived original completion evidence (2026-11-01;not amended-revision evidence):** owner-reported independent review and approval; 77 integer arithmetic checks passed (27 complete vectors, 32 equality/reserve/delta checks, 18 exact quotients); JSON/layer declarations, 20 scenario IDs, local links/anchors and whitespace verified. No app/runtime tests claimed. Acceptance trace: full state/no invented statistics — HB1-001/011/012/020; advances/splits — HB1-003/004/009; confirmed transfer/unchanged observation/earmarks — HB1-010/014/015; optional reconciliation — HB1-005/006/007/019; incomplete historical close — HB1-016/017/018. Local commit reference: branch `docs/hb-001-financial-model`, subject `docs(hb-001): accept checkpoint-first financial model`; final commit hash is reported to the owner. No GitHub issue/PR or push.

### HB-002 · Specify immutable month versions and backdated corrections
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-001 · **Area:** domain/architecture
**Deliverables:** `docs/adr/0002-month-closing-and-corrections.md`, scenario updates.
**Review artifacts:** [Accepted corrected ADR0002](adr/0002-month-closing-and-corrections.md),[owner re-acceptance](DECISIONS.md#corrected-adr-0001-and-0002-re-acceptance--2026-11-01). Owner confirms repeated independent review of D32..D35 and resolution of all four findings. Done as documentation/scenarios;original acceptance/evidence retained below. Local documentary proof is recorded in the correction-regression document;no runtime success claimed.
**Acceptance:** specify complete contract for closing both with month-end observation and with unknown end balance; preserve actual last historical observation/date, known allocation and earmark states, completeness/cutoff metadata and original versions. Closing after a December transfer must retain November history; no final-day checkpoint requirement or invented bank data. Define effective/recorded/same-day order, backdated corrections, transfer lineage/proposal retries and historical versus current lifecycle.
**Owner UX clarification:** D26..D28 and HB2-031..038 make fresh actual balance + complete vector + consented carry/funding one ordinary atomic update;same-amount real check is new. No background financial work;explicit deferral and technical redistribution-only remain. Negative F does not invalidate ordinary carry;negative A is invalid.
**Fresh-start decision:** D29..D31 and HB2-039..046 define explicit A/B selection with neither default. B clears past planning allocations in one real-check update even after missed months;historical free deficits remain historical,unpaid reserves and savings persist fully with reviewed current funding. No compulsory per-month carry/close chain;excluded complex A policy cannot block B.
**Cases:** F-009/F-010/F-013/F-018.

**Archived original completion evidence (2026-11-01;not amended-revision evidence):** owner-reported independent review and scoped approval;98 exact BigInt arithmetic assertions (41 complete vectors,39 reserve/savings/free checks,18 delta/evidence identities),46 sequential scenario specifications,Berlin DST/month boundaries/leap-year checks,local links/anchors,architecture JSON/layers and whitespace verified. Python unavailable;equivalent bootstrap checks ran through Node,not the Python script. Exact final evidence is in the scenario document. Acceptance trace:closing/completeness HB2-001..005/026/036/040;immutable versions/late corrections HB2-006..009/013/019/022/027/030;ordering HB2-012/021/023;atomicity/retries HB2-014/015/024/028/031..035/045;full earmarks/fresh start HB2-010/011/037..044/046. Scoped exclusion oracles HB2-016/017/025/038. Local commit subject:`docs(hb-002): accept immutable month closing and corrections`,branch`docs/hb-002-month-history`;final hash reported to owner. No push/PR or runtime implementation.

### HB-003 · Formalize daily forecast and carryover algorithm
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-001, HB-002 · **Area:** finance rules
**Deliverables:** examples, pure function input/output contract, edge-case specs.
**Owner correction review:** D32..D35 authorizes correcting all affected documents now,including ADR0001/0002. The [analysis archive](planning/hb-003-allocation-correction-proposal.md) explains provenance;[correction regressions](../tests/scenarios/phase-01/hb-003-allocation-correction.md) record current proof. No legacy financial data/migrations exist;historical-overspend mechanism and overdraft scope remain undecided.
**Review artifacts:** [Accepted ADR0003](adr/0003-daily-forecast-and-liquidity.md),[HB3 cases](../tests/scenarios/phase-01/hb-003-daily-forecast.md),[HBL cases and final evidence](../tests/scenarios/phase-01/hb-003-safe-liquidity.md). Owner confirms final independent review and acceptance of D36..D39 after the three editorial corrections. Q-HB1-01 resolved within scope;no runtime tests or implementation implied. HB-004 remains Planned/not started.
**Acceptance:** A>=0/full R/S once,signed F/nonnegative deficit and exact inclusive budget floor remain. Main safe limit must protect selected reserves/savings in every period regardless of due date,and preserve other-month allocations. Budget guideline is secondary only. Verify the preserved max(A,R+S) formula,grouped informational shortage labels,selected possible claims,visible dated old-state results,unavailable unknown states and exact Berlin age>=7 reminder in the Accepted specification;no automatic financial actions.
**Cases:** F-003/F-005/F-006/F-009.

**Completion evidence (2026-11-01):** owner-reported final independent review and explicit acceptance;local final status/arithmetic/reference checks recorded in HBL evidence. Trace:F-003 received real funds;HB3-010 rejects negative A and asserts accepted safe1666/r2;C01..C08 accepted all-period formula;HBL-018 alternative transitions;HBL-019..028 D37..D39/calendar/unknown-state coverage. Earlier checks and corrections remain archived. No commit,push or PR.

## M1 — Platform, authentication, persistence, pure finance

### HB-004 · Bootstrap Next.js TypeScript project
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-001, HB-002, HB-003 (reviewed M0 exit gate) · **Area:** platform
**Deliverables:** Next.js App Router, package lockfile, lint/typecheck/test/build scripts, setup docs.
**Acceptance:** local dev + build commands run; TypeScript strict; no PWA, no service worker; project retains docs/ and .agents/skill files.

**Owner acceptance update:** the HB-005 request explicitly confirms HB-001..HB-004 completed and accepted. The following paragraph records the earlier verification-stage state; its pending-review sentence is historical.

**Local evidence (2026-11-01):** `pnpm.cmd lint`, `pnpm.cmd typecheck`, `pnpm.cmd test` (1 real server-render test), `pnpm.cmd build` passed; `pnpm.cmd install --frozen-lockfile --offline` passed. Dev server on 127.0.0.1:3002 (3000 occupied) and production server on :3003 returned HTTP 200 with the expected heading. `git diff --check` passed. Full evidence, version compatibility and pending checks: [PROJECT_CONFIG.md](PROJECT_CONFIG.md). Browser visual QA and Python docs check were unavailable locally. Independent review and explicit owner acceptance remain required; not Done. No commit, push or PR.

### HB-005 · Build MUI responsive shell and translations
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-004 · **Area:** UI
**Deliverables:** MUI custom theme, light/dark/system, RU/DE/EN localization, responsive placeholders.
**Acceptance:** keyboard/touch usable for phone and desktop; translated labels in all languages; theme persisted; no extra Tailwind/shadcn stack.

**Review artifacts:** [Scope and scenarios](planning/hb-005-ui-shell.md), [actual verification and limitations](planning/hb-005-verification.md). Five routes, MUI SSR integration, Light/Dark/System, RU/DE/EN and browser preferences implemented. Independent review and owner acceptance remain pending; not Done. No commit, push or PR.

### HB-006 · Define and migrate database schema (Neon + Drizzle)
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-001, HB-002, HB-004 · **Area:** persistence
**Deliverables:** schema, migration scripts, synthetic fixtures, DB integration tests.
**Acceptance:** account_id and ownership on financial records; complete allocation revision+month uniqueness and atomic sum validation; idempotency/expected revision; immutable audit/month close references with unknown end-balance support; local migration reproducible; synthetic data only.
**Accepted scope:** 19 storage tables, versioned generated/custom SQL, private account-locked batch primitive and real PostgreSQL tests. [Implementation, evidence and remaining use-case gates](planning/hb-006-verification.md). Independent review completed, both findings fixed, owner acceptance confirmed on 2026-11-02. HB-007 authorization and later financial preview/selection/confirmation use cases remain unimplemented.

### HB-007 · Google OAuth with single-user allowlist
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-004, HB-006 · **Area:** security
**Deliverables:** protected routes, server-side identity/ownership checks, env example.
**Acceptance:** Google account not allowlisted denied; cannot read/write via direct endpoint bypass; session secure; secrets never committed.
**Evidence:** [HB-007 verification and Skill usage evidence](planning/hb-007-verification.md); independent review and live OAuth acceptance pending.

### HB-008 · Money, dates and financial-period types
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-003, HB-004 · **Area:** domain
**Deliverables:** pure cents arithmetic, Berlin date/period utilities.
**Acceptance:** no floating point money; cents totals exact; period boundary in Europe/Berlin; leap year/end-of-month verified with unit tests.

**Review artifacts:** [approved scope and implemented API](planning/hb-008-money-dates.md), [executed verification and acceptance](planning/hb-008-verification.md). Pure signed-int64 bigint primitives, exact string/JSON codecs, Gregorian dates for years 0001..9999, Berlin instant conversion and financial periods implemented. Independent review completed with Critical/High/Medium/Low: 0/0/0/0; approved without corrections. Owner explicitly accepted HB-008 on 2026-11-02. Reviewer additionally reports 27212 primitive checks in each of TZ=UTC and TZ=America/Los_Angeles; earlier lint/typecheck/Vitest/build evidence belongs to Codex, not a reviewer rerun. No database/auth/dependency changes, commit, push or PR.

### HB-009 · Event/audit storage and idempotent updates
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-006, HB-008 · **Area:** domain/persistence
**Deliverables:** event writers, optimistic version and transaction-safe batch interface.
**Acceptance:** repeat request doesn't duplicate action; concurrent writes reject/retry safely; partial writes never persist; audit retains before/after and effective/recorded dates.

**Review artifacts:** [implementation contract](planning/hb-009-audit-idempotency.md), [executed evidence and skill usage](planning/hb-009-verification.md), [HB9 scenarios](../tests/scenarios/phase-01/hb-009-audit-idempotency.md). Existing account-locked commitBatch extended with immutable normalized commands, mandatory audit, validated replay receipts and explicit transaction outcomes. No public event endpoint or HB-010+ commands. Independent re-review completed; owner accepted HB-009 on 2026-11-02; open findings 0/0/0/0. No new migrations, dependency changes, Neon access, commit, push or PR.

### HB-010 · Bank checkpoints and reconciliation intervals
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-001, HB-006, HB-008, HB-009 · **Area:** finance
**Deliverables:** enter/check/backdate actual balances with complete confirmed allocation revision; latest real observation; optional known/unexplained net read model independent of normal update validation.
**Acceptance:** every checkpoint has full allocation sum equal balance; late input preserves newer observation and active state through explicit revision handling; no transaction/explanation required, no inferred income, no synthetic final-day checkpoint. Interval K/U is explanatory only.
**Cases:** F-010/F-011/F-018.

**Review artifacts:** [implementation contract](planning/hb-010-bank-checkpoints.md),
[executed verification and skill usage](planning/hb-010-verification.md),
[HB10 scenarios](../tests/scenarios/phase-01/hb-010-bank-checkpoints.md).
Private HB-007/HB-009 confirmation/read composition, complete checkpoint companions,
H/K ordering/corrections, protected chronological head, affected-report pending flags
and D with explicitly unavailable production K/U. One approved forward migration;
no operation/lifecycle/transfer/forecast/UI workflow. Independent implementation
review completed; owner accepted HB-010 on 2026-11-02; open findings 0/0/0/0.

### HB-011 · Obligations: full reserve and lifecycle
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-006, HB-009, HB-010 · **Area:** finance
**Deliverables:** create/amend/paid/cancelled, optional partial settlement, potential claims.
**Acceptance:** reserve 100% unpaid remainder; no partial reserve UI/API; marking paid never debits card; cancelled separately releases reserve; previous states visible.
**Cases:** F-001/F-002/F-006/F-007/F-017.

**Review artifacts:** [implementation contract](planning/hb-011-obligations.md), [executed verification](planning/hb-011-verification.md), [HB11 scenarios](../tests/scenarios/phase-01/hb-011-obligations.md). Immutable full lifecycle/metadata, H/K, audited payment evidence, atomic actual checkpoint payments and one forward SQL migration. Independent implementation review completed; Medium resolved in R2; owner accepted HB-011 on 2026-11-02; open findings 0/0/0/0. Commit, push and PR follow acceptance.

### HB-012 · Savings events and release
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-009, HB-010 · **Area:** finance
**Deliverables:** immutable savings lifecycle/evidence, H/K, voluntary release and calendar persistence; confirmed funding carryover remains HB-013.
**Acceptance:** savings subtract from free but not bank balance; changes don't auto-debit; deficit offers release but never does it silently.
**Cases:** F-008.
**Review artifacts:** [contract](planning/hb-012-savings.md), [scenario matrix](../tests/scenarios/phase-01/hb-012-savings.md), [executed verification](planning/hb-012-verification.md). Approved plan implemented; independent review completed; owner accepted on 2026-11-02. No commit, push, PR or Neon access.

### HB-013 · Period allocations, deficits, advances, rollover
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-001, HB-003, HB-009..HB-012 · **Area:** finance
**Deliverables:** complete user-confirmed allocation vectors, same-bank redistribution, purchases funded by existing cash across periods, one-button confirmed transfer with full reserve/savings funding history; optional financing-detail proposals separate from cash state.
**Acceptance:** each A>=0 and sum(month balances)=anchoring actual B>=0, future money isolated; no required delta allocation/suspense; transfer requires consent, target cash/earmarks count once and old active cash clears. No automatic application of operation details or invented income/expense from state deltas; all A>=0 and sum(A)=B>=0;negative F remains valid.
**Cases:** F-003/F-004/F-005/F-009/F-015.

**Review artifacts:** [contract](planning/hb-013-period-allocations.md), [acceptance mapping](../tests/scenarios/phase-01/hb-013-period-allocations.md), [actual verification](planning/hb-013-verification.md). Private allocation-only redistribution, confirmed CARRY/FRESH_START/DEFER, immutable full funding states, scoped proposal/cancellation and proven semantic replay; one forward0005. Independent static source/fixture review completed; calendar-fixture High fixed, re-reviewed and accepted; open findings Critical/High/Medium/Low: 0/0/0/0. Owner accepted HB-013 on 2026-11-02. Final evidence: 533/533 unit, 278/278 PostgreSQL (76/76 HB-013), timezone subset 281/281 in each environment; lint/typecheck/build/architecture and migration0005/replay PASS. Test execution is implementer evidence, not an independent reviewer rerun. No commit/push/PR/merge performed; publication and CI/merge evidence remain separate.

### HB-014 · Daily forecast and full budget projection API
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-003, HB-010..HB-013 · **Area:** finance
**Deliverables:** pure read models for account,period budget free/reserved/savings,secondary budget guideline,main safe daily estimate under reviewed HB-003 formula,and actual observation freshness.
**Acceptance:** dates inclusive, cents floor, negative free gives daily zero, no invented observed daily bank amounts; period switch safe.
**Cases:** F-003/F-006/F-008/F-009.

**Review artifacts:** [contract](planning/hb-014-daily-forecast.md), [scenario mapping](../tests/scenarios/phase-01/hb-014-daily-forecast.md), [verification](planning/hb-014-verification.md).
Owner accepted HB-014 on 2026-11-02. Independent static source/test review completed: APPROVED; open findings Critical/High/Medium/Low: 0/0/0/0. Codex execution evidence: 639/639 unit, 302/302 PostgreSQL (106 unit + 24 PostgreSQL targeted HB-014), timezone subset 503/503 in each environment; lint/typecheck/build/architecture and existing migration apply/reapply passed. The independent reviewer inspected source and tests but did not run PostgreSQL/Vitest; this static review is separate from Codex's executed verification. No commit, push, PR, CI run or merge performed for HB-014; Git publication is a separate step.

### HB-015 · Finance domain tests and CI gate
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-004, HB-006..HB-014 · **Area:** quality
**Deliverables:** Vitest unit, DB integration, CI guard for business invariants.
**Execution:** this task consolidates coverage and CI evidence, not the first writing of tests. HB-004 establishes the runner; HB-006..HB-014 add/run their relevant tests alongside each implementation. No UI use of finance projections before the HB-015 gate.
**Acceptance:** scenario IDs mapped to executed tests; authentication and concurrency covered; exact command output recorded; no claims of success without running.

**Review artifacts:** [contract](planning/hb-015-finance-tests-ci.md), [scenario specification](../tests/scenarios/phase-01/hb-015-finance-tests-ci.md), [verification and Owner Acceptance](planning/hb-015-verification.md).
Owner accepted HB-015 on 2026-11-03. Owner-reported independent ChatGPT repeat review R1: APPROVED; open findings Critical/High/Medium/Low: 0/0/0/0. Codex's executed R1 evidence: 729/729 unit (including 84 checker tests), 302/302 PostgreSQL integration, 509/509 LA subset with exact UTC identity parity; finance coverage gate, lint/typecheck/build/architecture, migration apply/reapply and isolated DB17 passed. These are recorded R1 runs, not new documentation-finalization runs. Independent review approval is separate from Codex execution; no additional ChatGPT test execution is claimed. No GitHub Actions run or branch-protection verification is claimed. Commit, push, PR, merge and deploy require a separate owner publication instruction.

## M2 — End-to-end first usable version

### HB-016 · Dashboard and period switch
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-005, HB-007, HB-014, HB-015 · **Area:** UI
**Deliverables:** prominent actual balance, free, reserved, savings, daily forecast, date of last observation, deficit/period indicators.
**Acceptance:** usable responsive phone/desktop; no future receipts in current monthly forecast; stale balance warning after ~7 days; text labels accompany colors.

**Review artifacts:** [approved plan](planning/hb-016-dashboard-period-switch.md), [implementation evidence and Owner Acceptance](planning/hb-016-verification.md). Owner accepted HB-016 on 2026-11-03 after owner-reported independent ChatGPT review: APPROVED; Critical/High/Medium/Low: 0/0/0/1. The Low finding is nonblocking and remains recorded without an invented description or claim of resolution. Owner-reported manual Google OAuth verification used local PostgreSQL and confirmed the NO_ACCOUNT state. Original executed evidence is preserved; no runtime checks were rerun for this documentation-only acceptance update.

### HB-017 · Single atomic 'Update budget' flow
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-010..HB-014, HB-016 · **Area:** UI/application
**Implementation authorization and acceptance:** owner authorized implementation and explicitly accepted its current state on 2026-11-03 with a known Medium exception. Owner-reported independent ChatGPT implementation review: **CHANGES REQUESTED**, Critical 0 / High 0 / Medium 1 / Low 0. **HB17-A03 remains partially implemented:** a separate public message for reliably known OAuth failure is not fully implemented; the owner consciously accepts this limitation without a fix. This is not a claim of full A03 acceptance-criteria PASS or reviewer approval. Publication was authorized by the owner in principle; this documentation-only turn explicitly excludes commit/push/PR/merge/deploy. [Plan](planning/hb-017-update-budget.md), [51 scenarios](../tests/scenarios/phase-01/hb-017-update-budget.md), [Owner Acceptance](planning/hb-017-verification.md#owner-acceptance--2026-11-03), [accepted exception](DECISIONS.md#hb-017-owner-acceptance-with-known-medium--2026-11-03).
**Deliverables:** observation date/balance form, paid/cancelled + reserve/savings edits, split allocations, review/submit.
**Acceptance:** one save for actual checkpoint plus full balance distribution, optional earmark changes, no required operations/net explanation; paid with same balance warns and requires fresh affirmation. Redistribution/transfer alone reuses confirmed unchanged balance; no auto debit or synthetic observation; show consent and revision timeline.

### HB-018 · Obligations and savings management screens
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-011, HB-012, HB-016, HB-017 · **Area:** UI
**Deliverables:** obligation list/details and history, savings goals/history.
**Acceptance:** edit/close/cancel with full history; savings release may be suggested during deficit but needs click; no partial reserves.

**Owner Acceptance — 2026-11-03:** owner finally accepted HB-018 after
owner-reported independent ChatGPT repeat review R1: **APPROVED; Critical 0 /
High 0 / Medium 0 / Low 0**. Medium 1 is corrected and covered by six component
regressions. Retained R1 execution:861 unit/component,332 PostgreSQL,509 timezone,
22 supplementary LA; these are prior Codex runs, not new documentation-stage runs.
[Approved plan](planning/hb-018-obligations-savings.md),
[42 scenarios](../tests/scenarios/phase-01/hb-018-obligations-savings.md),
[Owner Acceptance, verification and retained evidence](planning/hb-018-verification.md#owner-acceptance--2026-11-03).
**Accepted limitations:** browser QA B01–B07 and physical screen reader remain
NOT EXECUTED because the runtime was unavailable; owner consciously accepts the
residual risk, not a browser PASS. History cursors remain process-local; HB17-A03
is unchanged. Owner Acceptance completes documentation only and is not itself
publication authorization; commit/push/PR/merge/deploy require separate permission.

### HB-019 · Manual month closing, versions and rollover
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-002, HB-013, HB-014, HB-017 · **Area:** finance/UI
**Deliverables:** auto-start next calendar period, await-manual-close state, immutable closing snapshot, correction versions.
**Acceptance:** calendar opens automatically, cash transfer only after one-button confirmation; preserve full reserves/savings and existing target cash once. Support manual close with unknown actual end balance and real last observation/date, known historical allocations/earmarks, completeness flag and immutable versions; no PDF or final-day checkpoint required. Old history survives later transfer/payment; coordinate HB-002 contract.
**Cases:** F-009/F-013.
**Implementation:** [R1 and authorized scope correction](planning/hb-019-month-closing-versions-rollover.md), [verification, acceptance and retained limitations](planning/hb-019-verification.md).
**Completion / Owner Acceptance (2026-11-05):** owner confirmed completion of manual testing and accepted HB-019. Owner-reported independent ChatGPT static review of `HB-019-pending-correction-20261105.zip`, SHA-256 `e5ff2dff103e376516833592cd69912ffc1e7ffbcc2a6e41207c27e941dc89b4`, is **APPROVED, Critical/High/Medium/Low 0/0/0/0**. Codex's executed gate belongs to the accepted implementation fingerprint `62dd581631f76cfeb84596bd2ea4b01722004761c0aed679e31241290277f060`: 960 UTC unit/component, 436 PG, DB17 PASS, 552 timezone; lint/typecheck/build/finance PASS. This document-only closure does not rerun or reattribute those tests.
**Retained limits:** HB19-UX-01–07 corrected/accepted; HB19-UX-08 / Q07 remains **OPEN / NOT REPRODUCED**. Google/relogin authenticated E2E, physical AT, real200% zoom and browser checks not repeated on the accepted final fingerprint remain **NOT EXECUTED**. Prior Chrome9/9 is historical evidence only. No publication is authorized; later product decisions are outside this acceptance. HB-019.1/HB-020 remain Planned.
**Historical owner browser QA (2026-11-04): Review / CHANGES REQUESTED.**
[HB19-UX-01–08 findings and status chronology](planning/hb-019-browser-qa-findings-2026-11-04.md),
with planned HB19-Q01–Q07 regressions. Owner observed partial close/correction;
reload/relogin/PG durability and render diagnosis remain unverified. This is
documentation approval only; corrections require separate implementation authorization.

### HB-019.1 · Budget-update UX and month-transition clarity
**Status:** Done (independent repeat review APPROVED and Owner Acceptance 2026-11-08; retained verification limits below) · **Priority:** P0 · **Dependencies:** HB-013, HB-017, HB-018, **HB-019 Owner Acceptance** · **Area:** product rules/UI/application
**Scope:** refine the primary update UX per owner D40–D45. Same-month routine
needs no transition choice absent unresolved old-period funding. A user-chosen
"Начать месяц с актуального остатка" maps to FRESH_START with explicit actual
check, full vector, old obligations/savings funding review and consent; secondary
named CARRY (ACTUAL or REUSE) and DEFER remain separately selectable. Show
meaningful before/after amounts, old debt origin vs funding and voluntary
savings. No automatic savings, debit, month-end inference or silent mode change.
**Dashboard scope addition (owner, 2026-11-04):** visually separate the latest
confirmed card observation from the selected-month budget. CURRENT keeps the
dated card balance primary; PAST makes selected-month A/R/S/F primary, with
truthful active-vs-as-closed provenance; FUTURE makes already-funded planning
A/R/S/F primary without expected income or future bank-cash claims. For PAST
and FUTURE show latest card cash secondarily with its real date and an explicit
"not the selected month's balance" explanation. Historical month-end cash is
shown only from an actual final-day observation under the existing historical
contract; otherwise "Остаток на конец месяца неизвестен". No inference from
checkpoint differences, substitution of current B, or rewriting closed versions.
RU/DE/EN, 320px/desktop/zoom, semantic reading order and keyboard access required.
See plan section 1.1 and planned scenarios **HBUX-026–032**; no code or normative
financial change is authorized by this addition.
**Accepted restriction:** existing Q-HB17-01 **option A** stays. Same-identity
funding transfer plus payment/other lifecycle edit in one batch refuses with
SAME_IDENTITY_COMPOUND_NOT_SUPPORTED and no writes; guide two **individually
confirmed** updates, transition first, lifecycle second. No hidden split writes.
**Non-goals:** remove domain modes, multi-source CARRY, new financial formulas,
new DB schema, redesign HB-019 closing, multi-account/second card, deployment.
**Acceptance:** exhaustive reviewed decision mapping, D36 parity, preservation
of history/H/K and identities, explicit consents, no background writes, clear
RU/DE/EN copy and a11y/mobile; browser and isolated synthetic PG regressions,
including unchanged-money and old-paid-same-identity refusal/2-step recovery.
**Plan:** [HB-019.1 planning contract](planning/hb-019-1-budget-update-ux.md) ·
[scenarios](../tests/scenarios/phase-01/hb-019-1-budget-update-ux.md).
**QA follow-up scope:** [HB19.1-UX-01–05](planning/hb-019-browser-qa-findings-2026-11-04.md)
records distinct Overview/Months, noncurrent cash attribution, historical preview
versus current guidance and readable success/actions; HBUX-026–036 are planned
proof alongside earlier cases. Broader HB-019.1 UX does not block HB-019 as a
whole; closed-history presentation remains an HB-019 correction. Status Planned P0.
**2026-11-08 ownership clarification (D47):** HBUX-001–036 remain exclusively
HB-019.1. Complete all-state browsing/pagination and the three history perspectives
are HB-019.2 (HBH-001–007); no existing HBUX requirement is moved or waived.
The owner reports independent audit-plan APPROVED; this alignment is documentation
only and still needs independent review. HB-019 acceptance remains satisfied.
**Authorization:** documentation alignment approved; owner separately approves implementation,
review/acceptance, and every commit/push/PR/merge/deploy step.

**Final acceptance and publication authorization — 2026-11-08:** the owner reports
independent repeat ChatGPT review **APPROVED, Critical/High/Medium/Low 0/0/0/0**
and accepts HB-019.1, including the final-day confirmed-balance correction and
separately authorized finance-fingerprint work. This dated acceptance supersedes
the earlier Planned/Review authorization snapshots above. The implementation and
financial invariants are unchanged by finalization. See [UX verification](planning/hb-019-1-verification.md)
and [finance verification](planning/hb-019-1-finance-gate-verification.md) for exact
executed evidence and the fresh run required by these protected-document edits.
Authenticated browser QA, real 320px, real 200% zoom and physical AT remain
**NOT EXECUTED**; HB19-Q07 remains **OPEN / NOT REPRODUCED**. These limits are
accepted and retained, not converted to PASS. HB-019.2 stays **Planned / P0**;
HB-020/HB-021/HB-022 are not implemented here. The owner authorizes one logical
feature-branch commit, push and PR to main, followed by CI. No merge, squash merge,
deploy or production change is authorized.

### HB-019.2 · Complete saved financial history
**Status:** Done · **Priority:** P0 (owner D46–D48, 2026-11-08) · **Dependencies:** HB-010, HB-013, HB-014, HB-017, HB-018, HB-019, HB-019.1 · **Area:** history/read/UI
**Separate Owner Acceptance — 2026-11-16:** [D59](DECISIONS.md#hb-0192-and-hb-020-separate-owner-acceptance--2026-11-16) explicitly accepts HB-019.2 independently of HB-021. See [implementation evidence/addendum](planning/hb-019-2-verification.md#owner-acceptance-addendum--2026-11-16), [HB-021 F](planning/hb-021-f-history-verification.md) and [J](planning/hb-021-j-verification.md). Older Review/pending acceptance and NOT EXECUTED statements below are historical; acceptance oracles, fingerprints and unexecuted limitations are retained, with no new runtime PASS.
**Deliverables:** all saved checks and financial states across current/past months;
complete bounded navigation, original/corrected states and separate immutable
closing-version context. A latest-ten list is insufficient. HB-020 independently
follows HB-019.1; HB-021 waits for both tasks.
**Acceptance:**
1. All saved checks/revisions/funding/lifecycle states are reachable without omissions or duplicates, including legacy transitions and more than ten updates.
2. Distinguish existing daily as-known state(H,K), same day H with later corrections/new K, and selected immutable report version; show real observed/effective/recorded provenance and retained confirmed same-day order. Do not claim exact reconstructed state after each same-day event (HB-027).
3. Preserve full A/R/S/F, identities and historical funding; UNKNOWN differs from observed zero; no inferred bank flows, live past forecast or latest-B substitution.
4. Owned, bounded, consistent read-only20-row pages over budget_updates use captured K_index/lastSeq; validate each private request and reject invalid/foreign/inconsistent parameters. No cursor encryption/signing/TTL/sessions; re-entry/explicit refresh starts a fresh cut. No money/audit/receipt/head/report writes.
5. Required financial/unit/component/isolated-PG proof remains HB-019.2. Per D54, actual browser/auth/navigation, RU/DE/EN, 320px/desktop/native 200% zoom, keyboard and physical AT execution belongs to HB-021 and remains NOT EXECUTED until run there before HB-021 acceptance.
**Cases:** HBH-001–007 specification and financial/U/C/P proof owned here; real-browser/AT execution inherited by HB-021 under D54, without new IDs/oracles. HBUX-001–036 remain HB-019.1.
**Non-goals:** new finance formulas/schema, correction/closing writes, transaction/PDF reconstruction, extended comparisons/charts (HB-022).
**Plan:** [history plan](planning/hb-019-2-financial-history.md) · [scenarios](../tests/scenarios/phase-01/hb-019-2-financial-history.md).
**Authorization (owner 2026-11-11):** R1 implementation and context maintenance independently APPROVED (0/0/0/0 each); documentation finalization, fresh checks, feature commit/push/PR authorized. No Owner Acceptance, Done, merge or deploy. See [D54](DECISIONS.md#hb-0192-browser-verification-handoff--owner-2026-11-11) and [execution report](planning/hb-019-2-verification.md).
**Owner clarification2026-11-09:** [D50–D53](DECISIONS.md#hb-0192-mvp-boundary--owner-2026-11-09)
selects daily precision, ordinary server paging, existing resource guards and
no finance-gate expansion before MVP. All retained batches/sources remain reachable;
missing mandatory source is visible error, not an omitted batch. Full A/R/S/F,
identity/funding/UNKNOWN rules stay. Applicable HBH tests require actual U/C/PG/
browser results mapped in one report; existing gate PASS does not enforce HBH.
Exact intra-day reconstruction is HB-027, not an MVP prerequisite. Preserve the
41 conditional cleanup candidates and B0 start from fresh squash-merged origin/main.
Protected context changes require separately authorized freshness maintenance and
a fresh run before publication; no manifest/checker/CI changes in this stage.

### HB-020 · First-run budget onboarding and recurring payment templates
**Status:** Done · **Priority:** P0 (owner D45) · **Dependencies:** HB-007, HB-009, HB-010, HB-011, HB-017, HB-019.1 · **Area:** auth/finance/UI
**Separate Owner Acceptance — 2026-11-16:** [D59](DECISIONS.md#hb-0192-and-hb-020-separate-owner-acceptance--2026-11-16) explicitly accepts HB-020 independently of HB-021. See [implementation evidence/addendum](planning/hb-020-implementation-verification.md#owner-acceptance-addendum--2026-11-16), integrated [D](planning/hb-021-d-finance-verification.md), [E](planning/hb-021-e-recurring-verification.md) and [J](planning/hb-021-j-verification.md). Older Planned/pending review/acceptance and NOT EXECUTED statements below describe their dated stages; no oracle, fingerprint or unexecuted result is rewritten.
**Deliverables:** after admitted Google login, first run presents actual B/date and complete month allocation A with one explicit confirmation. Any missing single owned EUR technical account with stable internal name is created in the same transaction as the first real checkpoint/vector/audit/receipt; no public account-creation/name step and no account on login. Existing empty accounts resume actual confirmation without recreation.
**Acceptance — onboarding:** reauthorize every operation; owner comes from session. One atomic real confirmation with A>=0/ΣA=B and durable original-command/status/replay; same/different-key concurrent submissions cannot create another account or silently record a losing financial update. Changed same-key payload conflicts. Rollback removes all new account/financial/audit/receipt rows; UNKNOWN requires result resolution/original replay. Before confirmation B/A/F remain UNKNOWN, explicit observed B=0 is valid. Preserve existing identity/preferences/account names/financial history; storage errors and multiple accounts never mean absence or permit repair/selection.
**Acceptance — recurring:** Under [D56](DECISIONS.md#hb-020-monthly-decisions--owner-2026-11-11), an enabled template offers a new calendar-month instance even with old unpaid debt. Reading writes nothing. Explicit ACCEPT creates exactly one ordinary full-reserve obligation after reviewed integer-cent amount editing. Explicit DECLINE ("Не добавлять за этот месяц") durably suppresses only owner/account+templateId+originPeriod, with typed audit/receipt but no obligation, payment, bank operation or change to B/A/C/V,R/S/F or bank-check date. Both outcomes are final and mutually exclusive per key; retries/races resolve one proved winner. Next enabled month is offered independently of prior DECLINE. Disable stops future offers, preserving debts/decisions/history; local close without DECLINE writes nothing and may reappear. Old debt retains identity, full remainder/reserve, origin/current funding and history, with no automatic move/debit. Already paid before access and included in B may be DECLINED without false payment history; an existing obligation uses its normal Paid/Partial/Cancelled lifecycle and required financial confirmations. Config edits, funding changes, disable/re-enable or later payment/cancellation never reset a decided key. Template dueDate=null; ordinary optional dueDate unchanged. No income/receipt trigger or schedule. D43/D44 remain.
**Resolved:** [Q-HB20-NEW-INSTANCE](OPEN_QUESTIONS.md#hb-020-monthly-instance-suggestion--resolved-d56) by D56; decision storage/exclusion remains a technical proof gate.
**D57 initial funding:** one loaded context P, no two month controls; initial ACCEPT origin=funding=P, full R[P], no bank/A/checkpoint or old-debt transfer. Separate existing D43/D44 transitions remain.
**Cases:** F-016; [HB20-A01–A09, B01–B04, T01–T03](../tests/scenarios/phase-01/hb-020-first-run-and-recurring-templates.md). Actual automated proof is recorded separately in verification; real-browser/physical accessibility remains NOT EXECUTED. D54 transfers HBH execution only; HB-021 does not replace HB-020's own browser acceptance.
**Current authority — 2026-11-12:** [D57](DECISIONS.md#hb-020-contextual-month--owner-2026-11-12) plus D55/D56 and the approved R1 plan. The owner authorized the local implementation and now the focused post-review correction and F-016 definition maintenance. Local code/proofs are recorded in [verification](planning/hb-020-implementation-verification.md); authenticated browser/accessibility and independent review/Owner Acceptance remain pending. No schema change or publication is authorized; HB-020 is not Done. Older document-only stage descriptions are historical.

### HB-021 · Core browser E2E, a11y and responsive QA
**Status:** Done · **Priority:** P0 · **Dependencies:** HB-016..HB-020 (including HB-019.1 and HB-019.2), plus the separately reviewed finance-fingerprint stage before final evidence · **Area:** quality
**Deliverables:** Playwright flows for mobile/desktop, multi-locale, auth boundaries, first-run onboarding, recurring bills, actual checkpoints, FRESH_START/CARRY/DEFER UX, savings, same-identity two-step payment and closing; complete HB-019.2 history in all three perspectives. Reuse HBUX/HBH/HB20 contracts without duplicating scenario ownership.
**Acceptance:** tests actually execute and pass against isolated synthetic DB; reviewed fixes, no data/privacy exposure and no unverified browser PASS.
**Inherited execution — owner D54, 2026-11-11:** HB-021 owns all still-unexecuted real-browser/AT portions of HBH-001–007: authenticated history access/navigation, original/later/immutable-v1/v2 views and reload, all-history pagination/filter/refresh/error/basis/privacy/no-write flows; RU/DE/EN; 320px/desktop; native 200% zoom; keyboard/focus/announcements and physical screen-reader output. Every item is **NOT EXECUTED**. HB-021 must execute and record these assertions before its own Owner Acceptance; it must not redefine financial oracles or relabel U/C/P proof as browser evidence. See [D54](DECISIONS.md#hb-0192-browser-verification-handoff--owner-2026-11-11). This transfer does not grant HB-019.2 Owner Acceptance.
**D50–D53 boundary2026-11-09:** HB-021 verifies all applicable HBH daily H/K,
source completeness and immutable-report behavior; exact intra-day reconstruction
(HB-027) does **not** block HB-021/MVP/release. The existing fingerprint stage is
already accepted in HB-019.1; fresh protected-context/run maintenance remains
required before publication. No HBH gate-binding or CI expansion is an MVP gate.

**Owner Acceptance — 2026-11-16:** the owner confirms independent review of A–J, J **APPROVED with no findings**, and accepts HB-021 under [D58](DECISIONS.md#hb-021-owner-acceptance--2026-11-16). Unit1170/1170, PG544/544, LA552/552, DB17 two selected tests, H48/48 and reduced I smoke2/2 passed. Historical J Finance Gate:596 scenarios,803 obligations,1171 references; run `1cf82f39-3cef-42e3-8ab5-e82e4f75aadc`.

**Accepted exceptions and dependencies:** provider Google login/relogin and native200% zoom remain **NOT EXECUTED**; full WCAG/AT/NVDA/VoiceOver is outside mandatory MVP acceptance. These explicit owner exceptions supersede the inherited planning blockers above for HB-021 only; synthetic session proof is not provider proof. Integrated dependency runtime/HBH/HB20 paths are accepted through A–I; separate HB-019.2/HB-020 task statuses and acceptance records are not promoted here. Financial/ownership/privacy/history assertions and Accepted ADR0001–0003 are unchanged.

**Evidence/publication:** [A–J traceability and publication record](planning/hb-021-publication.md), [plan](planning/hb-021-browser-e2e-a11y-responsive.md), [H+I](planning/hb-021-hi-verification.md), [J](planning/hb-021-j-verification.md). Historical reports, FAILs and receipts remain unchanged. Finalization changes protected contexts: necessary hashes are maintained without changing Gate semantics, and fresh CI must pass on the final proposed source. Historical J PASS is not that new CI result. Commit/push/PR are authorized; merge and deploy are separate.

## M3 — Reporting and historical onboarding

### HB-022 · Bank-calendar versus financing-month reports
**Status:** Done · **Owner Acceptance:** 2026-11-17, D63 · **Priority:** P1 · **Dependencies:** HB-019, HB-019.2 · **Area:** reporting
**HB-022-R3 current — 2026-11-17: Done / Owner Accepted (D65).** Владелец подтверждает независимое ZIP-ревью **APPROVED (0/0/0/0)** и принимает R3 целиком. [План](planning/hb-022-r3-chart-readability.md), [verification и correction evidence](planning/hb-022-r3-verification.md), [D65](DECISIONS.md#hb-022-r3-owner-acceptance-and-gated-release--2026-11-17). Разрешены один scoped commit с обязательным `docs/CODE_QUALITY_HOOKS.md`, push своей R3-ветки и PR; squash merge/production только после exact-SHA CI и подтверждённых release gates. Это приёмка реализации, не production PASS. Базовая приёмка HB-022 и прежние результаты/NOT EXECUTED сохранены; записи ниже — история.
**HB-022-R3 follow-up — 2026-11-17:** [План читаемости графиков](planning/hb-022-r3-chart-readability.md) подготовлен для независимого ревью ChatGPT: оси/подписи/hover/tap «Остатков», легенда/шкала/точные A/R/S/F «Месяцев», mobile. Только planning; R3 implementation/publication NOT AUTHORIZED, тесты NOT EXECUTED. Вопрос об opt-in линии против прежнего D60 — Q-HB22-R3-01. Статус Done/Owner Acceptance базового HB-022 не изменён.
**Acceptance and review — 2026-11-17:** the owner explicitly accepts HB-022 in full and its optional unexecuted limitations; [D63](DECISIONS.md#hb-022-owner-acceptance-and-gated-release--2026-11-17) preserves mandatory release gates. The supplied independent APPROVED concerns the final mobile CSS correction; no independent whole-HB-022 verdict is inferred. [Verification](planning/hb-022-readonly-verification.md) retains correction A–D, 41/41 UI/architecture regressions including nine new mobile cases, 81/81 real Chromium component cases, scoped TS/lint/gate results and earlier PG/finance evidence. Production release is not claimed. Former **BLOCKED / REVIEW** status and the protected-menu blocker are historical, resolved by the owner's specific test authorization and subsequent evidence.
**Historical implementation evidence — 2026-11-16:** [Reduced read-only verification](planning/hb-022-readonly-verification.md): new unit/UI12/12, disposable PG11/11, unchanged finance regressions211/211 passed; scoped strict typecheck/lint passed. Four protected shell assertions expect six links while the authorized Analytics menu yields seven; old tests remain unchanged. Further implementation stopped at that regression conflict. Responsive/browser gates, independent review and Owner Acceptance remain unexecuted; no Done is claimed.
**Later owner scope/authorization — 2026-11-16:** [D61](DECISIONS.md#hb-022-reduced-read-only-analytics-scope--owner-2026-11-16) excludes the separate confirmed-transfer chronology and authorizes one strictly read-only P1→P4 pass after sequential evidence gates, with new analytics files/tests and minimal navigation/i18n only. Earlier D60 planning-only/no-implementation statements are historical authorization snapshots. Existing engine/readers/verifiers/selectors/persistence/auth/schema/tests remain immutable; any necessary out-of-scope change is STOP. No Done/Owner Acceptance or publication is granted. The [updated plan](planning/hb-022-analytics.md) governs the reduced three-tab scope; previous P1 B01 remains historical evidence for the excluded block.
**Planning approval — 2026-11-16:** [D60](DECISIONS.md#hb-022-approved-planning-and-ux--owner-2026-11-16) approves [plan/Q22-01–04 and UX](planning/hb-022-analytics.md); **plan approved; implementation not authorized**. DOC-HB22-01 is the completed documentation step inside HB-022, not a separate HB task or completion of HB-022. **P1–P4 implementation NOT AUTHORIZED**; future P1 must prove the narrow private read-only contract and combined resource bounds before UI. HB-020/HB-021 evidence informs the accepted baseline without replacing separate D59 acceptance. No publication is authorized.
**Deliverables:** extended month comparison, funding-origin analytics and checkpoint charts; deeper bank-calendar versus financing-month analysis. Basic full history and its three perspectives belong to HB-019.2 P0; HBUX presentation remains HB-019.1.
**Acceptance:** does not count rolled-over free funds as new income; no fabricated daily balances.

### HB-023 · Safe historical October import
**Status:** Cancelled (owner decision) · **Date:** 2026-11-17 · **Priority:** P1 · **Former dependencies:** HB-010, HB-019, HB-022 · **Area:** import
**Disposition:** owner cancelled HB-023; do not import October. No importer, external archive/renderer, financial commands or database work will be implemented under this task. November remains independent and unchanged. Cancellation is not Done and claims no import/test evidence.
**Retained context:** [cancelled plan](planning/hb-023-october-one-time-transfer.md), [import disposition](IMPORT_OCTOBER.md), [closed questions](OPEN_QUESTIONS.md#hb-023--cancelled-owner-decision--2026-11-17). Any future October work requires a new explicit owner request.

### HB-024 · Optional categories and private export
**Status:** Cancelled (owner decision) · **Date:** 2026-12-20 · **Priority:** P1 · **Former dependencies:** HB-017, HB-022 · **Area:** reporting
**Disposition:** owner cancelled HB-024 (not Done). Private JSON/CSV export is not needed by the owner. Optional operation categorization and category corrections are moved into [HB-026](#hb-026--распознавание-и-аналитика-банковских-выписок) (bank statement parsing and analytics). No export endpoint, serializer or categorization code will be implemented under HB-024. Cancellation claims no implementation or test evidence.

## M4 — PDF bank statements (planning / gated)

### HB-025 · Архив банковских выписок
**Status:** Done (Independent Review: `APPROVED`; Owner Accepted 2026-12-20 on `feat/hb-025-bank-statement-archive`; publication, live Preview Gate `HB25-S19`, and cloud migration `0006` remain separately gated release steps) · **Priority:** P1 *(upgraded from `P2` by owner decision `Q-HB25-01`, 2026-12-20)* · **Dependencies:** M2, HB-022 (Done) · **Area:** documents / analytics UI
**Owner decisions (2026-12-20, all Option A approved):** `Q-HB25-01` (`HB-025`/`HB-026` → `P1`), `Q-HB25-02` (Vercel Blob Private for PDF + Neon PostgreSQL for metadata, with strict actual resource-identity prod/preview/local isolation), `Q-HB25-03` (server-side PDF upload up to `4 MiB`), `Q-HB25-04` (multiple distinct PDFs per month; physical Blob deletion while retaining metadata tombstone and audit), `Q-HB25-05` (authorized new-tab inline viewing preserving global `X-Frame-Options: DENY`), `Q-HB25-06` (normative `B` clarification deferred to `HB-026` planning, non-blocking for `HB-025`).
**Deliverables:** full user-facing private bank statement PDF archive:
- authenticated server-side PDF upload (`<= 4 MiB`), private storage in Vercel Blob Private (metadata/audit in Neon PostgreSQL, isolated local adapters in tests/CI), authorized new-tab inline view and download;
- explicit binding of each statement to a calendar month (`YYYY-MM`) independent of upload date;
- upload of multiple distinct statements for any past months and in arbitrary order;
- server-side content deduplication (`SHA-256`) preventing repeated upload of identical active files, plus serialized single-`putPrivate` per-key idempotency, `FOR UPDATE` activation fencing, `>= 24h` cleanup finalization and authoritative prefix reconciliation preventing undetectable PDF reappearance;
- compact isolated «Выписки» (`Statements` / `Kontoauszüge`) tab inside existing `/analytics` without modifying financial domain `View` or adding a new top-level navigation item;
- RU/DE/EN localization, mobile-first (`320×640`) and desktop (`1280×900`) responsive layout in existing MUI light/dark themes.
**Acceptance:**
- PDF archive is strictly optional and informational; zero automatic mutation of `B/A/R/S/F`, checkpoints, reserves, savings, daily limit or closed report versions (`BR-01..BR-11`, `ADR0001–0003`);
- every read/upload/view/download/delete is server-authorized by owned account (`HB-007`), enforces strict multipart/CSRF/PDF-filter/headers/privacy controls, composite DB constraints, deterministic keyset pagination, safe physical Blob deletion with retained tombstone/audit, and fail-closed actual Blob Store ID + Neon DB host/name isolation verified before any cloud write or migration (including isolated preview private-access verification before release);
- minimal forward-compatible DB schema ready for future `HB-026` without premature parsing, OCR, antivirus, categorization or statement-analytics infrastructure.
**Planning artifacts:** [technical & UX plan (R3)](planning/hb-025-bank-statement-archive.md) · [acceptance scenarios (R3)](../tests/scenarios/phase-01/hb-025-bank-statement-archive.md) · [decisions & questions](OPEN_QUESTIONS.md#hb-025--hb-026--архив-и-аналитика-банковских-выписок-owner-decisions-2026-12-20).

### HB-026 · Распознавание и аналитика банковских выписок
**Status:** Planned (concept & boundaries documented, R2 updated; separate planning, review and owner approval required) · **Priority:** P1 *(upgraded from `P2` by owner decision `Q-HB25-01`, 2026-12-20)* · **Dependencies:** HB-025, HB-010, HB-022 · **Area:** documents / analytics / finance-adjacent
**Deliverables (future concept):**
- supervised transaction extraction from archived PDF statements;
- automatic category suggestions with user-editable category corrections (migrated from cancelled `HB-024`);
- analysis of income, bank outflows vs consumer expenses (ATM cash withdrawals and internal transfers are not automatically counted as consumer expenses) and recurring payments separate from allocation deltas;
- calendar bank-history comparison against saved balance checkpoints, tolerating arbitrary discrepancies (including owner-counted cash inside `B`) without requiring discrepancy explanations or creating a separate cash ledger, and showing explicit intra-day ambiguity when operation order relative to a same-day checkpoint is unproven;
- support for missed months and absent checkpoints without balance interpolation;
- historical analytics enrichment while strictly preserving original immutable closed report versions (`v1`, `v2` only via explicit reviewed correction).
**Acceptance:** imported/parsed proposals are never auto-posted; zero automatic mutation of `B/A/R/S/F`, no double debit, no synthetic checkpoints, no automatic obligation confirmation and no daily limit change from PDF import; closed reports change only through explicit reviewed new versions.
**Concept & boundaries:** [HB-026 concept (R2)](planning/hb-026-statement-parsing-analytics-concept.md) · **Cases:** F-012/F-014.

## Post-MVP — separately gated precision

### HB-027 · Exact intra-day historical state reconstruction
**Status:** Planned · **Priority:** Post-MVP · **Dependencies:** released MVP, HB-019.2, separate technical plan/independent review/direct owner decision · **Area:** history/read
**Owner title:** «Точное восстановление исторических состояний внутри дня».
**Deliverable:** exact historical financial reconstruction at a confirmed position
inside a day, preserving source completeness, corrections-at-K-before-H, account
isolation and current financial behavior. Daily history and retained raw same-day
ordering remain HB-019.2; HB-027 does not block HB-021, MVP or release.
**Mandatory preliminary choice — neither selected nor authorized:**

- A: narrowly extend the existing read-only H/K/through-position path. Shared
  financial logic; risk of regression in working screens.
- B: separate historical assembler reusing existing selectors/validators.
  Isolated history path; risk of duplicated validation and semantic drift.

**Acceptance gates:** separate technical plan; independent review of alternatives
and regression proof; explicit owner choice/implementation authorization; actual
financial/auth/history tests before acceptance. No code, new plan/ADR or scenario
IDs are created now. Earlier “HB-027 deployment” was an unapproved idea, not this
task; HB-022–026 remain assigned, no HB-019.3 is added.
**Authority:** [D50](DECISIONS.md#hb-0192-mvp-boundary--owner-2026-11-09).

## Phase 2 usability follow-up

### HB-028 · Single-entry card balance and suggested monthly allocation · `HB-028 → #34`
**Status:** Done · **Owner Acceptance:** 2026-12-06 (independent ZIP review **APPROVED 0/0/0/0**) · **Priority:** P1 · **Dependencies:** HB-017, HB-019.1 · **Area:** UX / budget update
**Deliverables:** invisible local-draft balance-to-current-month allocation auto-fill for clean eligible seeds (preserving past zero rows), permanent draft lock (`manualVectorEdited = true`) solely on actual allocation/period/row edits while preserving focus/click/hover/selection and distinguishing temporary pauses (`reuse`, `CARRY`/`DEFER`, `parseBerlinDate` out-of-month/invalid/future dates, invalid balance, `B < sum(future)`), unified `FRESH_START` balance tracking (`past = 0, current = B - future, future` unchanged) without overwriting manually edited vectors, incompatible `reloadBase` protection (`autoBlockedByReload`), removed redundant controls (`restore-auto`, `freshStartApply`, permanent mode captions), `makeBudgetCommand` `balance`-before-`allocations` ordering, and the two authorized `calendar.target` fixes in `tests/integration/update-budget.test.ts` (lines 44 and 69).
**Acceptance:** [Issue #34](https://github.com/strakhovdenya/home-budget/issues/34), [plan](planning/hb-028-single-entry-allocation-ux.md), [scenarios](../tests/scenarios/phase-01/hb-028-single-entry-allocation-ux.md), [verification](planning/hb-028-verification.md); `BR-01/02/05/11`, `D40–D44`, `D62`, `ADR0001–0003`. Verification before PR: `check_agent_docs`, ESLint (`src` + HB-028 tests), `tsc` (excluding `tmp/`), targeted Vitest (`13` files, `201/201` including `tests/hb028-single-entry.test.tsx` `10/10` and `tests/finance-coverage.test.ts` `99/99`), targeted PG18 integration (`2` files, `31/31`; pre-M1/M2 full `18/18` `559/559`), Docker `finance-run.ts` (`D-00`..`D-15`, `lint-D`, `next-typegen`, `typecheck`, `own-next-build`), and D62 UI QA (`1280x800` EN light, `320x640` RU dark & DE light). PR CI runs full unfiltered `lint`, `typecheck`, `TZ=UTC` `pnpm test`, `build`, migrations, `test:integration`, `TZ=America/Los_Angeles` timezone subset, and `check-finance-coverage.mjs check` before squash merge.

### HB-029 · Compact and sortable obligations and savings management · `HB-029 → #35`
**Status:** Done · **Owner Acceptance:** 2026-12-06 (independent ZIP review **APPROVED 0/0/0/1**, SHA-256 `19560023589eca6d426b17884558b7272c515eacd458872eb61236b0ceaf4aa4`) · **Priority:** P1 · **Dependencies:** HB-018, HB-020 · **Area:** management UX / mobile shell / existing action handoff
**Deliverables:** single compact responsive presentation in `ManagementScreen` (`src/features/management/management-screen.tsx` and pure sorting/filtering/totals module `src/features/management/presentation.ts`, desktop table at `>= lg` (`1200px`) and compact collapsible list below `lg`, preserving legacy `orderedItems` compatibility without generic sorting frameworks or duplicated desktop/mobile state/loaders/actions), inline row expansion with mobile row-level chevron trigger and accessible naming, search + single compact filters/sorting disclosure showing current filter scope while collapsed, race-safe `listPending`/`detailPending` + `latestLoadedRef` reset, `suggestRelease` generation guard and `expandedDisplayed` auto-close (`R2-M1`), strict `actionsDisabled` (`detailError`, `hasNewData`, `knowledgeCut`), simplified mobile card text without `intro`/`showAllItems`/redundant month/amount repetition or ambiguous `totalTerminalHistorical`, exact checked `bigint` filtered totals (`parseCentsString`/`addCents`), symmetric RU/DE/EN i18n keys (`fullReserveShort`), plus narrow mobile `AppShell` header compaction (`53px` single row with menu trigger and `Home Budget` on `< md`, moving `<Preferences stacked />` and `sessionControl` to the bottom section of the existing mobile `<Drawer>`, leaving desktop and Settings unchanged, and adapting only mobile drawer detection/interaction in `tests/e2e/support/layout-history.ts` `preferenceScope` and `tests/layout-e2e/layout.spec.ts`) without modifying `management-reader.ts`, `domain/*`, DB schema, auth, dependencies, `BudgetDraftProvider`, `TemplateScreen`, or protected tests.
**Acceptance:** [Issue #35](https://github.com/strakhovdenya/home-budget/issues/35), [plan](planning/hb-029-compact-obligations-savings-ux.md), [scenarios](../tests/scenarios/phase-01/hb-029-compact-obligations-savings-ux.md), [verification](planning/hb-029-verification.md), [open questions](OPEN_QUESTIONS.md#hb-029--compact-obligations-and-savings-ux--owner-decisions-2026-12-06); `BR-01`..`BR-07`, `BR-11`, `D36–D44`, `D56–D57`, `D62`, `ADR0001–0003`. Authorized normative context hashes refreshed only for `docs/TASKS.md` and `docs/OPEN_QUESTIONS.md` in `tests/finance/coverage.json` without changing Finance Gate semantics. Final verification: `check_agent_docs`, `codex-quality/lint.cjs`, `tsc` (excluding `tmp/`), targeted Vitest (`8` files, `95/95` incl. `shell` `22/22` and `hb029-management-ui` `16/16`), Docker `migrate`, full `eslint --max-warnings=0`, `next typegen`, `tsc --noEmit`, `next build`, and D62 Playwright QA (`320px` touch/tap `53px` header, `768px` stacked drawer, `900px`/`1024px` compact list `3` full + partial `4th` card, `1280px` desktop table `9`/`8` rows); pre-presentation round also passed `tests/integration/management.test.ts` (PG18), `tests/finance-coverage.test.ts` (`99/99`), and `TZ=America/Los_Angeles`. PR CI runs full required checks before squash merge.

### HB-030 · Simplified budget confirmations and guided month start · `HB-030 → #36`
**Status:** Done · **Owner Acceptance:** 2026-12-07 (независимое ревью R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `acf7ad34625799cde51f8616dc3310beaa10d9db3050d4d876c8b66901b0f22c`; ветка `feat/issue-36-hb-030-simplified-confirmations`, база `f8e41cd67e5194e90a412fde465ffd2d683279cf`) · **Priority:** P1 · **Dependencies:** HB-019.1, HB-020, HB-028, HB-029 · **Area:** UX / confirmation simplification / presentation+app orchestration
**Deliverables:** UX simplification and month-start orchestration using existing commands (`BUDGET_UPDATE`, `PERIOD_TRANSITION`, `TEMPLATE_ACCEPT`, `TEMPLATE_DECLINE`, `MONTH_CLOSE`) with **zero** DB/schema changes, **zero** `src/domain/**` or `src/infrastructure/**` changes, **zero** `src/app/page.tsx` or `src/app/update-budget/page.tsx` changes (preserving `NO_ACCOUNT` and `tests/auth-boundaries.test.ts` with no extra template reads on `/` or `/update-budget`), and **zero** `PREVIEW` validator mode or `aggregateSchemaVersion: 2`: **0 standalone checkboxes** on routine daily updates and repeated same-day updates (technical `dayPlacement` derived safely without `orderAcknowledged` checkbox; `withExplicitPreviewConsents` synchronously supplies applicable flags at explicit action click while keeping `makeBudgetCommand` strict, retaining `preview` -> `confirm` with documented trade-off, and auto-expanding allocation inputs on manual/future-row/error states), **0** redundant checkboxes on changed-`B` `TRACKED_CARD` payments when `prior` is proven (`observedDate === seed.today || observedDate > seed.bank.observedDate`, `actualCents !== null && actualCents !== seed.bank.balanceCents`), **1** meaningful final month-transition confirmation (distinct mode labels for `FRESH_START`, `CARRY` actual/`reuse`, `DEFER` with no auto-funding-transfer and explicit complete-vector allocation edits, `REDISTRIBUTE`, plus orthogonal `D-10` composition) and **3** genuinely exceptional checkboxes only (`BR-02` unchanged/outside-with-`reason`/unknown-`prior` payment, `futureEdits` compared in exact cents only when future `A` actually changed, `reuse` `unchangedFunding`), proactive `D44` guidance (obligations and savings) + one contextual Step-2 action via fresh `actions.load()` after Step-1 `receipt` while preserving `Q-HB17-03` memory-only draft limitations (no unsaved draft or `requestId` recovery across full page reload/browser crash), derived `CURRENT` month-start guidance in `dashboardPresentation` across both `ACCOUNT_ESTIMATE` and explicit `?period=YYYY-MM` `PERIOD_ESTIMATE` via `protectionByPeriod` (`M5`), one `management.list` read per render across `src/app/obligations/page.tsx` + `src/app/management-page.tsx` (with `loadTemplates` independently calling `resolveDashboardAccount` + `requireOwnedAccount`), compact `#monthly-offers` header anchor in `ManagementScreen` without dynamic counter (`HB-029` density preserved), fail-closed `scopeKey` + `revision === seed.revision` + live `ManagementScreen` refresh invalidation (`home-budget:management-revision`) for `UNPAID` same-title debt hints on `/obligations` (`M6`), and R1/R2/R3 hardening (`H1`/`M1` consent reset & non-destructive restoration of uncommitted `D44` edits on mode/`CARRY`-`source` switches honoring `MAX=7`; `H2` committed `updateId`-bound Step-2 state, deduplicated accumulation, restore-to-Step-1, `UNKNOWN` -> `status()` recovery & fail-closed `load()`; `M2`/`M3`/`M4`+`R3` prioritized mobile `CURRENT` overview bank/safe cards, compact mobile `/obligations` list density with `visibleFull >= 1` on `320×640` RU/DE/EN and `8+` rows on `1280×900`, and above-the-fold plain-routine preview on `320×640` via `compactRoutineOrder && !showAllocationInputs` with stable `display: { xs: 'contents', lg: 'flex' }` preserving manual allocations, HB-028 auto-sync lock and `allocation-0` focus; `M7`/`L1`+`R3` two-checkpoint `S04c` domain proof and `codex-quality/lint.cjs` `checkChanges` `PASS` across all `20` touched/new TS/TSX files).
**Acceptance:** [Issue #36](https://github.com/strakhovdenya/home-budget/issues/36), [final plan (RU)](planning/hb-030-guided-month-start-ux.md), [final scenarios (RU)](../tests/scenarios/phase-01/hb-030-guided-month-start-ux.md), [verification (RU)](planning/hb-030-verification.md); `BR-01`..`BR-08`, `BR-10`, `BR-11`, `D23–D45`, `D55–D57`, `D62`, `ADR0001–0003`, `Q-HB17-03`. Five acceptance criteria, seven test groups (`HB30-S01`..`HB30-S07`), and approved planning decisions `Q-HB30-01`..`Q-HB30-05` (interaction-only adaptations in the 11 owner-approved test files plus `tests/hb030-month-start-ui.test.tsx`, with `tests/auth-boundaries.test.ts` untouched). Normalized LF SHA-256 updated solely for `docs/TASKS.md` in `tests/finance/coverage.json` without changing Finance Gate semantics. Local pre-release evidence: R2 historical baseline (`unit: 1265`, `PG18: 559`, `LA: 552`, `Finance Gate: 596`, D62 `15` checks), R3 targeted checks (`checkChanges` `20/20`, `eslint` `20/20`, Docker `typecheck`+`build`, `vitest` `6/6` `66/66`, `B-13`, `D-03/09/11/14`, `C-03`, `320×640` mobile routine/manual/invalid order checks), plus mandatory final pre-commit full E2E (`run.ts --auth`, `finance-run.ts --verify`) and GitHub Actions PR/main CI + `docs-check` release gates recorded upon completion.

### HB-031 · Obligations workspace tabs, per-tab ergonomics and terminology alignment · `HB-031 → #41`
**Status:** Done · **Owner Acceptance:** 2026-12-09 (независимое ревью R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`; ветка `feat/issue-41-hb-031-obligations-workspace-ux`, база `cc304f45557fbc51860985b1cddcae0a1ffb603e`) · **Priority:** P1 · **Dependencies:** HB-018, HB-019.2, HB-020, HB-029, HB-030 · **Area:** obligations UX / recurring workflow / terminology
**Deliverables:** three-tab `/obligations` workspace (`Обязательства / К добавлению / Шаблоны`, `Obligations / To add / Templates`, `Verpflichtungen / Zu prüfen / Vorlagen`) with strict `parseObligationsQuery` (`period` + `tab` allowlist, fail-closed, no `management.list`/`loadTemplates` on `NO_ACCOUNT`), `ManagementPage` `embedded` error/retry slot and full `key={scopeKey}` reset, single mounted `TemplateScreen` state owner + keep-mounted `ManagementScreen` inside `ObligationsWorkspace`, server-driven `initialPeriod`/`requestedPeriod` + `targetPeriodRef` + shallow `history.pushState`/`popstate` tab switching (0 DB requests, `#monthly-offers` fallback, `isPeriodNavigating` + `displayedTab = lockedTab` guard while `busy || review || unknown`, monotonic `confirmedRevision` floor from `CommitReceipt.aggregateRevision` (`bigint`) + derived `isSeedFresh` across post-commit load, `router.refresh`, incoming `initial` and manual `reload` so outdated snapshots from other periods never clear protection, incoming load failures surface localized errors + Retry on both recurring panels while preserving `UNKNOWN`/`saved`/active load errors on form Cancel, and newer incoming snapshots are not discarded during in-flight loads under `Q-HB17-03`), per-tab UX improvements (4-state obligation card semantics, search clear & mobile quick reset, desktop row-title expand, inline history loading, prioritized `PAID` action, collapsible revisions under plain `История изменений` without `total`, direct removal of `monthlyOffersAnchor`, local `<Dialog>` close on tab leave without touching `BudgetDraftProvider`, `/savings` preserved; responsive wrapping collapsible month bar, on-demand pencil amount editing displaying exact edited amount or ellipsized error without silent default substitution and resetting on period change/commit, `Добавить / Пропустить месяц / Позже` hierarchy, local restore for hidden `Позже` items, compact fail-closed `activeDebtNotice` guarded by `isSeedFresh` + `scopeKey` + `revision` + `home-budget:management-revision`, historical-title decisions disclosure; collapsed create/edit template form with Cancel, enabled-first alphabetical template sorting, compact `CONFIG` `review → confirm`, safe cancel focus), and symmetric RU/DE/EN terminology cleanup across `/obligations`, Dashboard, `UpdateBudgetScreen` (`/obligations?tab=to-add`) and `/history` user-facing labels with **zero** changes to `src/domain/**`, `src/infrastructure/**`, DB schema, Finance Gate semantics or `history-screen.tsx`.
**Acceptance:** [Issue #41](https://github.com/strakhovdenya/home-budget/issues/41), [plan (RU)](planning/hb-031-obligations-workspace-ux.md), [scenarios (RU)](../tests/scenarios/phase-01/hb-031-obligations-workspace-ux.md), [verification (RU)](planning/hb-031-verification.md); `BR-01`..`BR-08`, `BR-10`, `BR-11`, `D36–D45`, `D55–D57`, `D62`, `Q-HB17-03`. Five acceptance criteria (`AC-1`..`AC-5`), seven scenario groups (`HB31-S01`..`HB31-S07`), interaction-only adaptations limited to the 5 approved test files (`recurring-proof.ts`, `recurring.spec.ts`, `hb020-ui.test.tsx`, `hb029-management-ui.test.tsx`, `hb030-month-start-ui.test.tsx`) plus new `tests/hb031-obligations-tabs-ui.test.tsx` (`15/15`, protected tests untouched), and mandatory project-local skills recorded in plan §10. Normalized LF SHA-256 updated solely for `docs/TASKS.md` in `tests/finance/coverage.json` per explicit owner authorization without changing Finance Gate semantics. Pre-release evidence: R1 historical baseline (`unit: 1275/1275`, `PG18: 559/559`, `LA: 552/552`, `DB17: 2/2`, `Finance Gate: 596`, `E-01`..`E-12`, browser `HB31-S07`, D62 `8/8`), R3 targeted verification (`vitest` `4/4` `52/52` incl. `R2-M1/M2/M3` & `R3-M2.1/M2.2/L2`, `eslint`, `codex-quality/lint.cjs` `3/3`, `tsc --noEmit`, `320×640` `L2` Chromium check), plus mandatory final pre-commit Docker browser gates (`run.ts --auth`, `finance-run.ts --verify`, `recurring-run.ts --verify`), hosted GitHub Actions PR/`main` CI (`CI` + `docs-check`), and existing Vercel deployment verification recorded in PR/Issue/final release report upon completion.

## Backlog review workflow

- To start: choose the **first Ready** task. Agent reads AGENTS.md + related BR/ADR/scenarios. Agent proposes scoped changes and tests before coding.
- Before changing status to Done: reviewer confirms acceptance and records *actual* test evidence and commit/PR link.
- Record GitHub Issues only after explicit creation, with format `HB-001 → #<issue>`; do **not** assume Issues exist.
- A task dependent on unresolved ADR stays Planned / Blocked, not started by assumption.
- Don't create one giant PR for M1/M2; one coherent task or compatible small pair per PR.
