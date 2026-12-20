# Architecture — specification-first, Codex execution, Dark Factory-inspired

## HB-025 private bank statement archive (Done — Owner Accepted 2026-12-20)

Adds a strictly non-financial PDF archive inside `/analytics` via local UI `AnalyticsTab = View | 'STATEMENTS'` without modifying `domain/analytics/contracts.ts:View` or `AppShell`. Preserves all layer directions (`app -> features -> domain -> shared-pure`; `infrastructure -> domain + shared-pure`). Pure `src/domain/statements/` has zero external imports; `src/infrastructure/` adds `@vercel/blob`, `node:fs/promises`, and `node:path` to the explicit allowlist in `tests/architecture.test.ts`. Protected routes (`POST /api/statements`, `GET /api/statements/[id]/file`, `POST /api/statements/reconcile`) and Server Actions (`listStatementsAction`, `deleteStatementAction`, `reconcileStatementsAction`) enforce fail-closed local/cloud DB target & Blob identity checks before auth/DB access, `HB-007` ownership, CSRF, streaming body bounds, security headers (including `Referrer-Policy: no-referrer` route override in `next.config.ts`), and `SHA-256` verification on `PENDING_UPLOAD` recovery. See [HB-025 verification](planning/hb-025-verification.md).

**Delivery clarification — 2026-11-16:** HB-019.2 and HB-020 are implemented in the local tree and separately accepted **Done** by [D59](DECISIONS.md#hb-0192-and-hb-020-separate-owner-acceptance--2026-11-16); HB-021 acceptance is separately [D58](DECISIONS.md#hb-021-owner-acceptance--2026-11-16). Earlier planned/not-implemented/local-uncommitted/review labels below and in the dated implementation metadata of `architecture.json` describe their original stages; use [TASKS](TASKS.md) and dated verification for delivery status. [D60](DECISIONS.md#hb-022-approved-planning-and-ux--owner-2026-11-16) approves HB-022 planning/UX only, with a narrow private read-only contract in principle and P1 feasibility/resource proof still required. **P1–P4 implementation NOT AUTHORIZED**. No architecture, layer/import boundary, schema, selector or assembler changes are made by this clarification; machine-readable enforcement is unchanged.

## Saved-history scope — owner 2026-11-08 (planned, not implemented)

[D46–D49](DECISIONS.md#saved-financial-history-and-evidence-scope--2026-11-08)
requires user access to all saved current/past checks and financial states.
HB-019.1 owns presentation/update orchestration and existing report context;
[HB-019.2](planning/hb-019-2-financial-history.md) owns complete historical browsing.
As-known state(H,K), later-corrected same H/new K, and a selected immutable report
version are distinct read perspectives; use Accepted ADR0002 selectors, real dates,
full identity/funding evidence and UNKNOWN versus observed zero. No inferred bank
cash, live past forecast, new finance formula or read-triggered financial mutation.

Current HB-017 history is bounded to ten updates and some legacy transitions lack
an aggregate review. Private infrastructure readAt and immutable closing readers
are reuse candidates, not an implemented complete public history service.
Review an owned bounded index/read port, one captured cut and consistent paging
before implementation; app authorization, feature orchestration, pure domain
selection and infrastructure scoped coherent reads retain their dependency direction.
No new public endpoint, schema or library is selected here.
Dated owner [D50–D53,2026-11-09](DECISIONS.md#hb-0192-mvp-boundary--owner-2026-11-09)
selects budget_updates20-row server keyset paging (K_index/lastSeq), private action
parameters validated against owned retained anchors on every read, and existing
daily H/proven-K selection/report readers only. Echo/compare the basis to prevent
cross-cut page mixing. No signatures/encrypted cursors/secrets/TTL/history sessions,
new through-position in readAt/assembleSnapshot, separate intra-day assembler or
change of formulas/selectors/selectionContractVersion. Same-day order remains
retained source evidence; exact reconstructed position-state selection belongs to
Planned/Post-MVP HB-027 with A/B still unselected. No proactive read models/cache/
background work/materialization/index/migration or gate/CI expansion for HBH.
Current resource guards and layer directions remain. HB-027 does not block HB-021/
MVP/release; demonstrated failure of required daily precision returns to owner.
The machine-readable planned scope in architecture.json changes no layer/import
allowlist. D41–D42 already makes explicit FRESH_START the primary UI route while
CARRY/DEFER remain working secondary routes with no domain default; older carry-first
paragraphs below describe contract chronology, not current UI priority.

HB-019 is Done; older delivery-state labels below describe their dated phases.
Current status/evidence comes from TASKS. The separately authorized
[fingerprint stage](planning/finance-fingerprint-follow-up.md) changes no runtime
architecture in this documentation turn; no old receipts become current evidence.

## HB-018 management interface — local implementation, Review

`/obligations` and `/savings` compose narrow `domain/management` read ports through
`app/management-boundary.ts`. List, identity history and voluntary release proposal
authorize independently. `management-reader` uses one REPEATABLE READ READ ONLY
transaction, the existing bounded projection context and lifecycle/evidence
validators. All sources are validated before identity history pages of50; an
HMAC-authenticated read cursor pins owner/account/kind/identity/H/K/ordering/offset.
The immutable process cursor key contains no user data; process restart invalidates
cursors safely. No public arbitrary historical projection capability is exposed.

Client instance `BudgetDraftProvider` is scoped by authenticated owner plus an
owned account marker from fresh page composition. It retains one draft and original
unknown-outcome request in memory through route unmounts. A marker is not an
authorization credential or part of canonical financial commands. Management
selection resolves against fresh HB-017 seed revisions; shared BudgetEditors and
the existing preview/confirm/status/history actions are the only write flow.
No quick-save, browser persistence, URL financial identifiers, new schema, finance
formulas or import-direction changes. Existing HB17-A03 accepted Medium remains.
[Approved baseline](planning/hb-018-obligations-savings.md),
[local verification and limitations](planning/hb-018-verification.md).

## HB-014 projection layer

Pure domain/forecast consumes validated confirmed snapshots and implements Accepted
D36/D37–39. Private app composition reuses HB-007, with a feature-injected domain
read port. Infrastructure captures one account K/revision/pointer and Berlin server
date inside REPEATABLE READ READ ONLY; selectors resolve corrections at K before H.
Independent identity enumeration, conditional current-pointer guard, scoped period
mapping and mandatory evidence prevent silent empty forecasts. Bounded bulk context
reuses existing historical loaders without funding N+1 SQL or a second history
framework. Preflight source/work limits and final UTF8 wire limit refuse oversize.
No layer direction/allowlist, SQL schema, financial writer, UI or public endpoint
changes. [Contract](planning/hb-014-daily-forecast.md), [verification](planning/hb-014-verification.md).

## HB-013 implementation extension

Private period-transition composition reuses HB-007/HB-009. Pure transitions
validate whole vectors, allocation-only retained funding, single-source CARRY,
FRESH_START future preservation and DEFER. Existing HB-010 confirms initial/actual
checks; redistribution and combined transitions share checkpoint persistence and
historical placement. No second transaction manager or public event endpoint.

Immutable FUNDING_TRANSFER states extend obligation/savings H/K readers and their
mandatory evidence. One new position contains all atomic facts for a date. The
PERIOD_TRANSITION-only replay hook validates original confirmation, receipt and
committed mapping before stale/calendar checks. Durable cancellation is an
append-only control fact under the same account lock discipline. Final-candidate
report impact preserves pinned original versions and original pending flags.

0005 adds20th table (cancellation), scoped decision refs and relational guards;
full manifests/consent/H/K remain runtime-owned. Import directions and external
allowlists are unchanged. No forecast/UI/closing/operations/PDF implementation.
Contract: [HB-013](planning/hb-013-period-allocations.md).

## Shape
Single Next.js App Router TypeScript deployment on Vercel. Layered modular monolith; no separate backend for v1, no service worker/PWA. Product language: RU default, DE/EN. MUI theme with light/dark/system. Client UI invokes authenticated Server Actions / route handlers. Domain logic is pure TypeScript; DB adapters do not leak into finance formulas.

    src/app/                route layouts, server entry points
    src/features/           feature UI/application use cases
    src/domain/             money, periods, balances, obligations, savings, forecasts, closing
    src/infrastructure/     Drizzle repositories, Google OAuth, PDF blob adapter (future)
    src/shared/             types, i18n, UI foundation, logging, date utils
    drizzle/                migrations
    tests/scenarios/        spec scenarios; later executable integration/e2e tests

## Dependency direction
app → features → domain; infrastructure implements domain ports invoked by application use cases; domain never depends on React, Next.js, MUI, database or network. Split shared into `src/shared/pure/**` (framework-free utilities), `src/shared/ui/**` (MUI/theme/components) and `src/shared/i18n/**` (locale integration). Domain may import only shared/pure; pure utilities must not transitively import UI, i18n integration, ORM or framework packages. Root shared barrels must not bypass this boundary. Enforce via import lint rules and architectural tests once code exists. See docs/architecture.json.

## Persistence
PostgreSQL with **Neon as the selected provider** + Drizzle migrations, serializable or appropriate row-lock transactional update for each financial mutation. Provisioning, current plan limits and exact package versions remain implementation work; provider selection is not pending. No local file-based SQLite on Vercel serverless. Snapshot-based reporting + append-only audit/financial-event stream, not an opaque full event sourcing framework. Read models may be cached but are regenerable.

## Financial write boundary
HB-009 provides the authenticated write foundation without exposing financial
commands or an arbitrary-event endpoint. App composes HB-007 ownership checks
with a feature executor and injected domain repository port. Infrastructure
extends the existing account-locked Drizzle transaction, records mandatory
versioned before/after audit, and validates idempotent receipts. The app external
allowlist permits the existing `server-only` marker; no layer direction changes.
Commands are copied/frozen once before authorization yields. A private WeakSet
marks validated command provenance in memory only; it stores no financial state.
The private writer rechecks owner/account under the row lock, checks replay before
expected revision, and distinguishes confirmed rollback from unknown commit outcome.
See [HB-009 contract](planning/hb-009-audit-idempotency.md).

An ordinary B>=0 budget update saves an actual checkpoint AND one complete confirmed nonnegative distribution atomically;obligation/savings changes may be included. Validate exact sum,integer cents,scope,request/revisions. No operations or net-change explanation required. The forecast input contract separately represents a real negative bank observation without A and returns OVERDRAFT_POLICY_REQUIRED;no negative-balance write workflow,credit or allocation policy is implemented. R/S are period requirements,not necessarily funded subsets of A,and can exceed A/B. Possible claims enter R only when explicitly fully selected;ordinary unpaid remains fully reserved. Reject invalid updates without partial writes.

Redistribution/confirmed transfer against an already confirmed unchanged balance saves a new complete allocation revision anchored to that observation; it does not fabricate a bank observation or require re-entry of the same amount. A changed balance and transfer may share one update. Payment still requires fresh balance affirmation and the unchanged-balance warning. Allocation changes are state changes, not inferred bank operations.

Calendar month opens automatically; next-open carryover is a proposal requiring one-button user confirmation (option A). Confirmed transfer retains existing target funds, obligation/savings identities and full earmarks once; old active cash is cleared, historical revisions remain. No new bank operation is posted.

Owner clarification D26..D28 makes a fresh actual bank check + complete distribution + carry/funding consent one primary atomic update. An equal-balance real check is still a new observation; explicit redistribution-only reuses the old anchor. Detect current period on website access without background financial work. Unconfirmed drafts do not change financial state; carry can be deferred within an ordinary valid update. Check affected carry dependencies, preserving unrelated valid allocations. Negative A anywhere rejects;negative F does not block ordinary carry. Multi-source proposal composition remains open. No changes to pure domain/import boundaries.

Owner D29..D31 adds an explicit,nondefault A CARRY / B FRESH_START choice. FRESH_START confirms a real current observation,one complete new vector and a separate immutable non-carry decision,resetting past active planning balances while preserving their history and all full obligation/savings states. Review funding of those old earmarks into the current period;never infer payment/cancellation/release from reset. One account transaction handles several missed months without per-month transfers/checks/closes. Only unresolved A proposal details retain policy gates;B remains available regardless of old signs/count. Selection,validation and atomic repository boundaries are unchanged;no new runtime layer.

## Core read models

HB-010 implements private server bank-confirmation/read composition on the existing
HB-007/HB-009 boundary. Pure `domain/checkpoints` validates complete cash vectors,
immutable day ordering, correction tips and state(H,K); infrastructure persists
checkpoint/companion at one position and protects the chronological active head.
An older insertion advances knowledge without replacing a later valid C/V.
Microsecond UTC strings preserve instant order; shared/pure uses Date only for
explicit-instant Berlin conversion. Reads capture account K once before loading
immutable facts. Expected domain refusal throws inside the existing transaction.

One forward migration supplements HB-006 date/predecessor/root/child guarantees;
complete JSON manifests and historical dependencies remain runtime checks.
Only actually affected existing report heads are flagged/audited; closing versions
are never created or rewritten here. Unprovable report impact rejects explicitly.
Production intervals expose D with K/U unavailable; a pure future confirmed-evidence
contract performs checked unique-revision K/U without operation persistence.
No layer/import allowance changes, UI, public endpoint or HB-011+ workflow.
See [HB-010 contract](planning/hb-010-bank-checkpoints.md) and
[verification](planning/hb-010-verification.md).

- Latest confirmed bank balance by account (observed, not calculated from inferred net changes).
- One active complete allocation revision anchored to the bank observation, full reserves and savings, period free balances; historical revisions are selected separately, not summed.
- Daily projection with separate budget free/guideline and main safe estimate under D36,all-period protection diagnostics,observed date,as-of date and stale indicator;formula Accepted in ADR0003 after owner-reported final independent review;D37..D39 keeps old valid-state estimates visible,warning reads nonblocking,and reminder based on injected Berlin civil date (age>=7). No background/push/write side effects.
- Month closing versions with actual last-observed dates, historical allocation/earmark references, completeness flags and UNKNOWN end balance when no month-end observation exists. Closing never requires a final-day checkpoint. Later transfer does not erase old reports; HB-002 specifies cutoff/order/version details.

### HB-002 historical boundary after corrected-contract re-acceptance

[Accepted ADR 0002](adr/0002-month-closing-and-corrections.md) specifies `state(historical_through_date, evidence_recorded_cutoff_seq)`:resolve immutable corrections within the knowledge cut,then select historical checkpoint/vector and full obligation/savings states by confirmed effective positions. December transfer/payment positions are excluded from November even when closing in December. Reports pin exact source/ordering revisions and copied snapshot values;current pointers are not historical evidence. Historical/current anchor conflicts require explicit review,not automatic rebasing.

Domain functions receive dates,ordering manifests,revision facts and injected clock. Application preview/confirm use cases authorize and review changes. Infrastructure locks the account/report head and atomically stores immutable facts/snapshot,audit,idempotency result and mutable head pointers. Layers/import permissions are unchanged;the amended contract is also recorded in `architecture.json`. Older historical entry preserves newer confirmed states;corrected close versions require explicit approval and never rewrite v1. Complex A with several past source months must reject under Q-HB2-02 until separately approved,without blocking explicit FRESH_START. No algorithm for those A cases is accepted. Final forecast remains HB-003;runtime verification belongs to later implementation.

## Future statement import
Use private object storage (e.g. Vercel Blob private mode) and restricted download endpoint. PDF extraction, OCR and categorization are later, asynchronous processing with explicit approval; raw data never sent to analytics. Documents linked by account + statement period + upload timestamp.

Optional operation evidence and interval K/U are separate from the primary allocation state. PDF matching updates explanatory records, never automatically B or confirmed month balances. Repeated/overlapping evidence links to one operation; ambiguous matches stay pending without blocking normal budget updates.

## Auth / security

HB-007 implementation keeps Google/Auth.js configuration and the lazy Drizzle
identity repository in `src/infrastructure/auth/`; app composes protected page
checks, auth routes and Server Actions. The shell receives a rendered session
control slot, with no auth/database import in client components. Identity is bound
to the existing users table; no schema or finance-engine change. See [AUTH.md](AUTH.md).
Google OAuth with explicit email allowlist (verified Google identity), server-side authorization for every read/write and document download; secure session cookie, CSRF where applicable, no public signup. Never trust client amounts or account ids. Protect rate limits, logs, and backups.

## Multi-account evolution
Every bank snapshot and movement linked to account_id now; budgeting currently scoped to the primary card, not a fake cash account. Later allow per-account balances, internal transfers and optional combined report without relabeling transfers as income.

## Dark Factory philosophy, Codex implementation
Adopt **human-owned specs**, phased issues, scenario acceptance criteria, separate quality/functional review, evidence-based release; **do not** install godark CLI, Claude agents, .claude, godark.yaml, Claude runtime or autonomous PR merge. Repository instructions are AGENTS.md; project skills under .agents/skills. Details: docs/AGENT_FACTORY.md and docs/CODEX_WORKFLOW.md.

## Decisions needing proof early

[Accepted ADR 0001](adr/0001-checkpoints-and-allocations.md) defines complete checkpoint-anchored allocation revisions, explicit transfer consent and optional independent reconciliation, following owner clarification and owner-reported independent review. No suspense user category or mandatory residual/source ledger remains. Scenario oracles: [HB-001](../tests/scenarios/phase-01/hb-001-checkpoints-and-allocations.md).

- How to match optional statement evidence to intervals without touching confirmed budget distributions; this must not gate ordinary updates.
- How to rerun period projections after backdated entry while keeping all confirmed newer checkpoints and closure versions intact.
- How to surface combined funds and cross-period origin without double counting.
- Accepted ADR0003 completes HB-003:exact max-based D36 safe-main protection and D37..D39 warning/quality semantics are approved after owner-reported final independent review. Later implementation still needs executed scenario tests;no new layer or automatic financial action is introduced here.
These need deterministic scenario tests before app UI implementation.

D32..D35 corrects cash semantics without changing layers: A>=0,sum(A)=actual B>=0;F=A-R-S may be negative. Expected income and optional signed details cannot post cash. Prior ADR acceptance is historical;ADRs0001/0002 are re-accepted after owner-reported repeated independent review. There are no actual legacy financial records or migrations. Negative bank/overdraft and separate historical-overspend semantics remain owner questions.

## HB-011 obligations

Private server composition reuses HB-007/HB-009 and the extracted internal
checkpoint-persistence helper for one atomic payment + actual checkpoint/vector.
Pure obligations validates full lifecycle states, metadata, H/K and the complete
affected payment suffix against immutable originally confirmed audit evidence.
Reviewed same-action correction sets may depend on earlier positions in one batch.
One forward 0003 adds title/dueDate and relational guards with legacy refusal.
Complete ordering/consent/history/audit semantics remain runtime-owned.
Report heads alone may be marked pending; old versions remain immutable.
No import allowance/direction, UI, savings/funding transition or ledger is added.
Contract: [HB-011](planning/hb-011-obligations.md).

## HB-012 savings

Private savings boundaries compose HB-007/HB-009; full-state domain revisions use
existing HB-010 ordering/correction primitives and immutable confirmed release/
increase audit evidence. Shared historical-placement is extracted from HB-011;
checkpoint and obligation writers validate retained savings at the same K.
Report impact reuses bank/order proof with pinned savings refs, marking only
affected heads. No import direction/allowlist, UI, ledger or funding transition.
Contract: [HB-012](planning/hb-012-savings.md). Implementation awaits independent review.

## HB-017 atomic budget update

/update-budget composes HB-007 ownership with separately authorized feature load, preview, confirm, status and history operations. The client receives a minimal owned seed and decimal-string DTOs, holding only a memory draft. The pure domain candidate reuses HB-010–014 selectors/lifecycles; React and the writer contain no competing financial formulas. No generic writer, client-selected account, ledger or account provisioning is exposed. Existing layer directions and external allowlists are unchanged.

Load/preview use one REPEATABLE READ READ ONLY snapshot. Transition prepare can separately create immutable control proposal/period rows under an account lock after rechecking revision; no financial counters/facts change. Confirm rebuilds the complete candidate in one existing commitBatch transaction/connection/account lock, compares exact reviewed input and persists one position, sequence, vector, optional actual checkpoint and receipt. Original-to-final report impact runs once; old report versions remain immutable. Same-identity lifecycle/funding overlap is refused before terminal edits can hide it.

The private optional verifyReplay hook validates HB-017's immutable original proof before same-request replay. Legacy callers and canonical identity bytes are unchanged. Cross-request transition replay validates the whole compound command, proposal/decision/transfer mapping and funding/payment/release evidence. Unknown commit outcome retains the original command/requestId in the live form for authorized status or explicit same-key retry, without automatic resubmit.

Auth diagnostics are an isolated HB-017 change set. Actual policy/binding/session boundaries log closed category, stage, random correlationId and timestamp only. Public technical text requires independent configuration/availability evidence; AccessDenied and untrusted query values never establish Google denial. OAuth/JWT/CSRF/ownership rules, schema and dependencies are unchanged.

[Plan](planning/hb-017-update-budget.md), [scenarios](../tests/scenarios/phase-01/hb-017-update-budget.md), [verification](planning/hb-017-verification.md).

## HB-019 manual closing (implementation under review)

/months composes independently authorized closing load, preview, confirm, status,
version and canonical detail reads. domain/closing adapts the existing historical
selectors and checked finance calculations. The app boundary composes ownership;
infrastructure implements the ports. No import direction, dependency or storage
schema changes. Rollover continues through the existing /update-budget save.

Read/preview use one REPEATABLE READ READ ONLY transaction. Account-scoped
transaction advisory admission is cross-instance and transient: a concurrent read
refuses retryably and the lock remains held at least 50ms. Every chunk revalidates
the full selected original report within the per-operation budget. No persistent
preview token, new signing secret, report store or process affinity is required.
Confirmation is authenticated explicit exact-content consent, never proof that a
preview screen was visited. commitBatch locks the account and rebuilds pinned
H/K/revision/head, digest and evidence before appending the immutable report and
head audit pair. Original replay validates command, receipt and report first.

The historical period opt-in is restricted to closing. It admits all period IDs
reachable from facts at K, including future allocations, immutable identity
origins, all funding revisions and transition evidence. Missing/foreign refs
refuse. Ordinary projection/forecast and HB-017 retain their existing complete
current-period preflight. A later unreferenced period cannot invalidate old K.

[Approved R1 and authorized scope amendment](planning/hb-019-month-closing-versions-rollover.md),
[scenario contracts](../tests/scenarios/phase-01/hb-019-month-closing-versions-rollover.md),
[execution evidence and limitations](planning/hb-019-verification.md).

## HB-019.1 budget-update UX route (planned; no implementation authorization)

Owner decision D40–D45 refines `/update-budget` routing without creating a
second finance writer. UI words/actions map explicitly to existing HB-017
candidate/preview/confirm contracts: same-month `ORDINARY` actual check when
no past-period disposition is required; chosen new-month `FRESH_START` with actual
check, full A, and old funding proofs; secondary `CARRY` with supported actual or
reused checkpoint; secondary `DEFER` retaining old funding. Opening a screen
never selects or confirms a mode. An old-period unresolved allocation/funding
still requires explicit transition/deferral even if the bank check is current.

Client previews a single coherent H/K candidate and meaningful before/after
financial state with server-side preflight/consent. React has no money formulas;
D36 and source/identity validation stay in domain/infrastructure. Existing
same-identity transfer+lifecycle restriction is mandatory: refuse atomically,
retain draft and guide the user to two **separately confirmed** updates (first
transition, later payment/edit) rather than silently performing two commits.
Disjoint identities continue to work within the established contract.

HB-020's current first-run contract is [D55](DECISIONS.md#hb-020-product-alignment--owner-2026-11-11):
after admitted Google OAuth the owner confirms actual B/date and complete A
once, with no name/create-budget screen. Missing single technical owned EUR
account/internal stable name and first real C/V/audit/receipt commit atomically,
not on login or a preliminary hidden save. Existing empty accounts resume
real confirmation without recreation; before confirmation funds are UNKNOWN,
and explicit actual B=0 is valid. No account selector, multi-card model or
authorization expansion.

The independently owner-reported approved [R1 plan](planning/hb-020-first-run-and-recurring-templates.md)
proposes a private owner-lock → account-lock transaction-local composition,
initial draft/review translation and original evidence verification using the
existing financial planner/persistence helpers. Current HB-017 APIs do not yet
provide missing-account composition. The exact-schema template adapter invokes
ordinary writeObligations({changes:[CREATE]}) within the same tx/batch, with one
outer receipt and proved outer/inner/actual identity mapping; never broaden the
financial parser or start a second transaction.

Under [D56](DECISIONS.md#hb-020-monthly-decisions--owner-2026-11-11), an enabled template offers a new calendar-month instance even with old unpaid debt. Reading writes nothing. Explicit ACCEPT creates exactly one ordinary full-reserve obligation after reviewed integer-cent amount editing. Explicit DECLINE ("Не добавлять за этот месяц") durably suppresses only owner/account+templateId+originPeriod, with typed audit/receipt but no obligation, payment, bank operation or change to B/A/C/V,R/S/F or bank-check date. Both outcomes are final and mutually exclusive per key; retries/races resolve one proved winner. Next enabled month is offered independently of prior DECLINE. Disable stops future offers, preserving debts/decisions/history; local close without DECLINE writes nothing and may reappear. Old debt retains identity, full remainder/reserve, origin/current funding and history, with no automatic move/debit. Already paid before access and included in B may be DECLINED without false payment history; an existing obligation uses its normal Paid/Partial/Cancelled lifecycle and required financial confirmations. Config edits, funding changes, disable/re-enable or later payment/cancellation never reset a decided key.

The planned DECLINE transaction is decision-only typed audit/receipt, never
writeObligations or a synthetic bank check. Both outcomes share serialized key
admission and strict original-proof/status/UNKNOWN. ACCEPT alone uses the exact
CREATE adapter above; history admits audit-only DECLINE with month membership.
No income trigger/schedule. Template dueDate=null; ordinary optional dueDate stays.

Storage A/B, bounded proof, original replay/UNKNOWN and history kind/audit/month
membership remain technical gates; no storage or migration selection now.
New events must remain reachable without false bank checks or changed daily
H/K/immutable reports. Import directions/external allowlists are unchanged;
architecture.json needs no dependency-boundary edit in this alignment.
Protected hashes intentionally require separately authorized later freshness
maintenance; no gate/CI/evidence or runtime execution now.

[Decision](DECISIONS.md#hb-0191-budget-update-ux-and-hb-020-first-run-scope--2026-11-04) ·
[HB-019.1 plan](planning/hb-019-1-budget-update-ux.md).

## HB-019.1 review presentation candidate — 2026-11-08

Infrastructure budgetPresentation composes existing assembleSnapshot/projectAccount
selectors for before/after state through the effective date, with original knowledge
and candidate cuts. It copies display facts into the existing reviewed envelope.
The account-locked confirm compares the whole review; originalEvidence validates
new presentation copies at original H/K and permits older receipts without this
optional copy. No domain formula, writer transaction/schema or historical endpoint
changes. Historical result and current D36 are separate UI sections; saved amounts
come only from verified history. Full history remains HB-019.2. See
[verification](planning/hb-019-1-verification.md).

## HB-020 local implementation — 2026-11-12, independent review pending

D57 correction: template context P is loaded with the offer and displayed without independent month inputs. The strict template parser, exact adapter, commit admission and original verifier enforce initial originPeriod=fundingPeriod=P. EffectiveDate is the actual confirmation date, not P. Existing ordinary obligation/funding-transition APIs and import boundaries remain unchanged.

The owner's implementation request supersedes the earlier document-only runtime
gate above. The approved D55/D56 product rules are unchanged. Local code adds
first confirmation at the existing home page and monthly templates within
/obligations. Authentication/admission, installed stack, physical schema and
app -> features -> domain directions are unchanged. Domain ports live in
domain/onboarding and domain/recurring; infrastructure implements them. Existing
architecture fitness tests still enforce every import edge.

First confirmation derives the technical EUR account identity/name on the server,
locks the trusted owner before account discovery and atomically writes the actual
HB-017 plan, ACCOUNT_CREATED evidence and one batch/receipt. The transaction-local
commit helper never opens a nested transaction. Every batch now takes owner
FOR UPDATE before account FOR UPDATE: ordinary batch actor FKs otherwise risked
reversing the onboarding lock order. This serializes writes for one owner; it
does not add a UNIQUE(owner) constraint or change authorization.

Storage A is implemented locally: TEMPLATE_CONFIG, TEMPLATE_ACCEPT and
TEMPLATE_DECLINE batches retain typed TEMPLATE_CONFIG/TEMPLATE_DECISION audits.
The reader preflights all matching at-K rows/bytes before materializing them,
verifies original commands/hashes/receipts/config chains and both terminal
outcomes, and refuses corruption, duplicates or exceeded limits. There is no
latest-page business-key lookup, cache or process-local uniqueness mutex.
Limits are 2048 template updates, 12000 audits, 4 MiB preflight bytes, 64 template
identities and 4 million bounded source-validation work units. New writes reserve
1 MiB/128 audits of headroom; accepted descriptors are capped at 128 total and
256 KiB. Existing financial source limits remain authoritative too. Exceeding a
bound fails closed and never forgets old decisions.

ACCEPT adapts the immutable outer command to exactly one ordinary CREATE and
invokes writeObligations once in the same transaction. Inner commands have no
separate receipt. Original proof validates source version, adapter, identity,
event, position and reviewed day ordering. DECLINE/config create no financial
positions or bank/reserve facts. A repeated month-only DECLINE returns the
original proved receipt even with a new request key; conflicting intents name
the actual winning outcome. Disable or PAID/CANCELLED never reset a key.

History admits only the explicit new kinds/audits, verifies original evidence on
detail, and includes control dates plus selected decision origin month in filtered
membership. Existing H/K selection, 20-row paging and immutable closing versions
are retained. Bank checkpoints remain authoritative; template actions never
infer a bank debit, income, spending or funding transfer. D36 is unchanged.

This is uncommitted local implementation, not owner acceptance or publication.
Executed checks, exact source hashes and unexecuted real OAuth/browser gates:
[HB-020 implementation verification](planning/hb-020-implementation-verification.md).
