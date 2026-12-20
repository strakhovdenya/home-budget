# Remaining implementation-level questions

## HB-025 / HB-026 — архив и аналитика банковских выписок (owner decisions, 2026-12-20)

<a id="hb-025--hb-026--архив-и-аналитика-банковских-выписок-planning-2026-12-20"></a>

**Статус:** **RESOLVED (все варианты A утверждены владельцем 2026-12-20)**; `HB-025` — **`Done`** (независимое ревью `APPROVED`, **Owner Accepted 2026-12-20**; публикация, реальный Vercel Preview Gate `HB25-S19` и облачная миграция `0006` остаются отдельными предрелизными шагами). Реализация `HB-026` **НЕ РАЗРЕШЕНА** (остаётся `Planned`). См. [технический план HB-025 (R3)](planning/hb-025-bank-statement-archive.md), [отчёт верификации HB-025](planning/hb-025-verification.md), [концепцию HB-026 (R2)](planning/hb-026-statement-parsing-analytics-concept.md) и [сценарии HB-025 (R3)](../tests/scenarios/phase-01/hb-025-bank-statement-archive.md).

| ID | Вопрос | Принятое решение владельца (2026-12-20) | Статус |
|---|---|---|---|
| `Q-HB25-01` | Приоритет `HB-025` и `HB-026` | **RESOLVED — вариант A:** `HB-025` («Архив банковских выписок») и `HB-026` («Распознавание и аналитика банковских выписок») получают приоритет **`P1`**. `HB-024` остаётся `Cancelled`, `HB-027` не изменяется. | Закрыт |
| `Q-HB25-02` | Выбор приватного объектного хранилища для PDF | **RESOLVED — вариант A:** **Vercel Blob Private (`access: 'private'`)** для бинарных PDF, **Neon PostgreSQL** для метаданных и аудита, с обязательным строгим разделением production/preview хранилищ и БД, fail-closed проверкой конфигурации и изолированными локальными адаптерами в тестах/CI. | Закрыт |
| `Q-HB25-03` | Механизм загрузки и максимальный размер PDF | **RESOLVED — вариант A:** серверная загрузка через авторизованный Route Handler (`POST /api/statements`) с жёстким лимитом **`4 МиБ`** на один PDF-файл. | Закрыт |
| `Q-HB25-04` | Несколько PDF за месяц и семантика удаления | **RESOLVED — вариант A:** допускается несколько разных (по `SHA-256`) PDF за один календарный месяц; удаление — физическое удаление файла из Blob с сохранением исторических метаданных (`status = 'DELETED'`) и append-only аудита (после удаления тот же файл можно загрузить повторно с новым `requestId`). | Закрыт |
| `Q-HB25-05` | Способ открытия PDF для просмотра | **RESOLVED — вариант A:** авторизованный потоковый просмотр в **новой вкладке браузера** (`target="_blank" rel="noopener noreferrer"`, `Content-Disposition: inline`) без ослабления глобального `X-Frame-Options: DENY`. | Закрыт |
| `Q-HB25-06` | Нормативное уточнение определения `B` (включение наличных и произвольность расхождений с выпиской) | **RESOLVED — вариант A:** нормативное уточнение `B` отложено до планирования `HB-026` и **не блокирует `HB-025`**. Принятые `BR-01`..`BR-11` и `ADR0001–0003` остаются неизменными. | Отложен до `HB-026` |

## HB-029 — compact obligations and savings UX — owner decisions (2026-12-06)

**Статус:** RESOLVED (владелец утвердил план после независимого ревью ChatGPT с 5 обязательными уточнениями и разрешил scoped-реализацию). См. [план HB-029](planning/hb-029-compact-obligations-savings-ux.md) и [Issue #35](https://github.com/strakhovdenya/home-budget/issues/35).

- **Q-HB29-01 · RESOLVED — owner 2026-12-06:** утверждён **единый** компактный адаптивный обзор по умолчанию с inline-раскрытием выбранной строки на месте (без глобального переключателя `Compact / Expanded` и без модального `<Dialog>` деталей). На мобильном (`< md`) раскрывается сама строка по тапу с явным шевроном без полноширинной кнопки `Детали и история` под каждой записью, с сохранением доступного именования действия и совместимости существующих тестов.
- **Q-HB29-02 · RESOLVED — owner 2026-12-06 (вариант A):** по умолчанию фильтр `Статус` установлен на активные (`UNPAID` / `ACTIVE`); закрытые (`PAID`/`CANCELLED`/`RELEASED`) и `Все статусы` доступны через существующий фильтр статуса и штатный `Сбросить фильтры` без отдельной кнопки «Показать все». На мобильном при свёрнутой панели фильтров текущий охват фильтра виден прямо в контроле.
- **Q-HB29-03 · RESOLVED — owner 2026-12-06:** без правок `management-reader.ts` / `Obligation` DTO / схемы БД; используется локаль-зависимая сортировка по названию + `originPeriod` на уровне UI (`shared presentation change only`), причём выбранный критерий сортировки реально управляет порядком (сортировка по названию держит одноимённые записи рядом даже при смешанных статусах).

Принятые 5 обязательных уточнений к реализации зафиксированы в [плане HB-029](planning/hb-029-compact-obligations-savings-ux.md) (включая упрощённое обновление с закрытием устаревшей раскрытой панели без цепочек автодозагрузки истории, точные `bigint`-итоги с различением `outstanding`, возможных без резерва, фактических резервов, активных накоплений и исторических сумм терминальных записей, а также D36-согласованные синтетические вайрфреймы).

## HB-023 — Cancelled (owner decision) — 2026-11-17

**Final disposition:** owner cancelled HB-023, not Done. Do not import October or implement the proposed external archive. No outstanding implementation gate remains for this cancelled task. November stays independent and unchanged. No real financial values are retained here. See the [cancelled plan](planning/hb-023-october-one-time-transfer.md).

- **Q-HB23-01 · CLOSED — task cancelled:** historical identity-level states remain unproved; no reconstruction or investigation will be performed under HB-023. Closure does not claim evidence or a technical solution.
- **Q-HB23-02 · RESOLVED — owner 2026-11-17, product requirements:** October is exclusively historical statistics. Its obligations are active as of October 31 and must not affect any new-budget calculation from November 1. November is completely independent and must remain unchanged. No fictitious PAID/CANCELLED, transfers or changes to November financial history. This resolves product scope, not technical compatibility.
- **Q-HB23-02-T · CLOSED — task cancelled; compatibility NOT PROVED:** existing lifecycle/all-period liquidity has no archive boundary. Neither ordinary import nor external archive will be implemented under HB-023.
- **Q-HB23-03 · CLOSED — task cancelled; compatibility NOT PROVED:** later anchors/payments/transitions and November report impact were not verified against a database. No import or alteration of November is authorized; closure is cancellation, not proof of compatibility.

No database inspection, import implementation, test execution or financial writes were performed for HB-023. Private owner-confirmed observations are not copied into Git. Any future October work requires a new explicit owner request; the cancelled proposal grants no ongoing authorization.

## HB-022-R3 — визуализация проверок (planning only)

**Текущее решение — RESOLVED, owner 2026-11-17, D64:** владелец явно разрешил узкое opt-in исключение из D60 по [R3-плану](planning/hb-022-r3-chart-readability.md): только допустимые соседние фактические проверки, без соединений одной даты с неизвестным/неразличимым временем или недоказанным порядком, без обхода разрывов, промежуточных остатков и межстраничных соединений. Default — «Только точки», в режиме линии явное пояснение неизвестности. Разрешение реализации и границы тестирования записаны в [D64](DECISIONS.md#hb-022-r3-chart-readability-and-bounded-implementation--owner-2026-11-17). Исходный planning-вопрос ниже сохранён как история; R3 не объявлен принятым.

**Q-HB22-R3-01 · OPEN · 2026-11-17:** после независимого ревью требуется решение владельца о визуальном исключении из D60: опционально соединять фактические проверки прямыми отрезками, сохраняя default «Только точки» и подпись о неизвестных промежуточных остатках. [План R3](planning/hb-022-r3-chart-readability.md) не предлагает вычислять промежуточные остатки, аппроксимацию или интерполяцию. Текущий запрос разрешает только подготовку предложения; реализация не разрешена. До решения D60 не меняется; базовый HB-022 остаётся принят по D63.

## HB-021 local auth proof — planning question

**Current disposition — owner 2026-11-16:** ACCEPTED LIMITATION for HB-021 under [D58](DECISIONS.md#hb-021-owner-acceptance--2026-11-16). Google provider login/relogin remains **NOT EXECUTED**; accepted synthetic session E2E is not equivalent provider proof. The owner accepts HB-021 without that additional check, so this is no longer an HB-021 acceptance/publication blocker. No OAuth/network/credential change or provider execution is authorized. Separate HB-019.2/HB-020 task acceptance is not inferred. The dated original planning question and constraints below are retained as history, not the current HB-021 blocker disposition.

**Q-HB21-AUTH (2026-11-13, OPEN):** HB-021 must use synthetic local PostgreSQL
without changing OAuth, secrets or production. A proposed test-only offline
Auth.js encrypted session can exercise real application/session/ownership paths,
but cannot prove genuine Google login/relogin in **HB20-B01, HB20-B03 or HB20-B04**.
Each scenario requires separate session-authenticated browser and provider-login
evidence with independent statuses/run IDs; session PASS cannot close provider
proof or the full scenario. Current status for each: session NOT EXECUTED;
provider BLOCKED BY CONSTRAINT / NOT EXECUTED. B01 needs genuine first Google
login; B03 needs genuine logout/Google relogin and state recovery; B04 needs
genuine established-user Google login/relogin and normal navigation/history.

The offline E2E run remains loopback-only. Genuine Google OAuth needs external
access and may run only as a **separately agreed isolated test**, with owner-agreed
test client/identity/redirect, external destinations and execution boundaries,
separate environment/network permissions/run ID/evidence, and only synthetic
local PostgreSQL financial data. No production secrets/client or real financial
data may be used. This is not permission to enable egress in the offline run,
execute the provider test, or change OAuth/secrets/redirects now.

The owner must separately decide how to obtain the required provider proof.
No alternative evidence scope, equivalence, provider change, new redirect, auth
bypass or waiver is selected; existing acceptance criteria remain unchanged.
Independent session/finance QA can proceed after implementation authorization;
full acceptance remains blocked by unexecuted provider proof for B01/B03/B04.
See [HB-021 plan](planning/hb-021-browser-e2e-a11y-responsive.md#5-авторизация-что-именно-будет-доказано).
Planning only; no runtime or OAuth configuration change is authorized.

## HB-020 monthly instance suggestion — RESOLVED D56

<a id="hb-020-monthly-instance-suggestion--open"></a>
Historical OPEN anchor retained for D55 links; current disposition is resolved.

| ID | Open product question | Gate / accepted minimum |
|---|---|---|
| Q-HB20-NEW-INSTANCE | New monthly instance while older template debt is unpaid? | **RESOLVED 2026-11-11, owner D56:** new-month offer allowed despite debt; explicit ACCEPT or durable month-only DECLINE, final and mutually exclusive per owned template+origin month. No auto-create/transfer/debit. Disable and local ignore remain separate. |

[D56](DECISIONS.md#hb-020-monthly-decisions--owner-2026-11-11) closes the remaining HB-020 product question; D55 first-run remains.
Atomic composition, exact ACCEPT adapter, storage A/B covering BOTH terminal
outcomes and history are technical review gates, not extra product choices.
A requires bounded semantic proof/account serialization; B requires separate
migration consent and scoped UNIQUE across ACCEPT/DECLINE. Neither is selected.
[R1 plan](planning/hb-020-first-run-and-recurring-templates.md). Other question
dispositions below remain unchanged.

## History implementation questions — 2026-11-08

All four product choices are **resolved by owner D46–D49**: complete MVP history,
HB-019.2 P0, three H/K/report perspectives, and a separate fingerprint stage.
[Decision](DECISIONS.md#saved-financial-history-and-evidence-scope--2026-11-08); [history plan](planning/hb-019-2-financial-history.md).
No implementation, schema or new financial algorithm is approved here.

| ID | Remaining technical design | Gate |
|---|---|---|
| Q-HB192-01 | Owner D51/D52 selects budget_updates registry,20-row K_index/lastSeq keyset, private re-authorized/validated parameters and existing bounds; no signed tokens/TTL/sessions or proactive scale infrastructure | Policy resolved2026-11-09; amended read contract and parameter/basis tests still require repeat independent review before implementation. No latest-ten/age cap, hidden invalid-source batch or free numeric K authority. |
| Q-HB192-02 | Owner D50 selects existing daily H/K and immutable-report precision; all source/ordering evidence remains reachable, exact same-day position reconstruction deferred to HB-027 | MVP boundary resolved2026-11-09; review daily numerical oracles and honest UI labels. No through-position extension/new assembler. Any demonstrated inability to meet daily H/K must return to owner, not silently reduce correctness. |

[D50–D53](DECISIONS.md#hb-0192-mvp-boundary--owner-2026-11-09) is a dated
clarification, not a rewrite of D46–D49. HB-027's A(existing-path extension) versus
B(separate assembler) is **unselected** pending its own plan/review/direct owner
decision after MVP; it is not a HB-021/release prerequisite. HBH gate expansion
is deferred for post-MVP discussion. Existing protected-context freshness still
needs separately authorized maintenance and a fresh finance run before publication;
checker/bindings/CI and receipts are unchanged in this documentation stage.

D41–D42 makes intentional FRESH_START primary; no mode has an automatic domain
default. CARRY/DEFER remain additional explicit actions. D44 remains binding.
The dated HB-017 and earlier stages below retain their historical statuses;
[TASKS](TASKS.md) is the current delivery register. Their old no-runtime statements
are not current implementation claims. Multi-source CARRY/overdraft/historical
overspend remain outside approval. [Fingerprint plan](planning/finance-fingerprint-follow-up.md)
tracks D49; no context-hash refresh or receipt reuse is authorized in this stage.

## HB-017 planning review — 2026-11-03

**Resolved by owner on 2026-11-03.** The original questions are retained as history;
the dispositions below finalize HB-017 MVP scope, not new HB tasks.
See [accepted decisions](DECISIONS.md#hb-017-scope-decisions--2026-11-03).
See [HB-017 plan](planning/hb-017-update-budget.md) and
[scenarios](../tests/scenarios/phase-01/hb-017-update-budget.md).

| ID | Original question (history) | Accepted disposition — 2026-11-03 |
|---|---|---|
| Q-HB17-01 | Must one update support lifecycle edit/payment/release and funding transfer of the **same** obligation/saving? Current HB-013 excludes this compound; strict predecessor order and one new position per day prevent two dependent revisions at one position. | **Resolved — option A.** Lifecycle edits and funding transitions share one atomic update for disjoint identities only. Same-identity combination at one position receives typed refusal, zero partial financial writes and retained draft. No automatic split commits, fake positions/dates or weakened SQL/ordering. This is accepted MVP scope; same-identity compound support is not implemented or required. |
| Q-HB17-02 | Include auth diagnostic UX in HB-017 or approve a separate change set? | **Resolved — included in HB-017 as an isolated change set**, no new HB-ID, independent financial/auth test evidence. A01–A07 are mandatory. Safe RU/DE/EN diagnostics, no membership/existence oracle through messages/statuses/redirects/cookies; preserve fail-closed/OAuth/JWT/CSRF/ownership and test actual callback/session boundaries. |
| Q-HB17-03 | Is memory-only draft plus navigation guard sufficient, with explicit loss limits on reload/crash/full OAuth redirect? | **Resolved — memory-only.** Retain input on ordinary errors/conflicts and navigation within the mounted form; warn on unsaved changes. No financial localStorage/sessionStorage/IndexedDB/offline persistence or recovery promise after reload/crash/OAuth redirect. Unknown commit outcome uses original requestId and safe result checking, without automatic new financial action. |

Owner reports independent ChatGPT plan review **APPROVED**, Critical0/High0/Medium0.
Implementation still requires separate owner authorization; HB-017 remains Planned.
Existing accepted financial rules and all other questions below are unchanged.

Owner D32..D35 fixes actual-money allocations:A>=0,sum(A)=observed B>=0. Negative F=A-R-S from full obligations/savings remains valid. Expected income is excluded;an actual receipt can be allocated after a real checkpoint without a separate income operation. [Decision record](DECISIONS.md#actual-money-allocation-correction--2026-11-01). ADR0001/0002 are re-Accepted for corrected D32..D35 after owner-reported repeated independent review;original acceptance is historical. ADR0003 Accepted,HB-003 Done after owner-reported final independent review.

## Resolved by owner clarification

- Actual bank balance/date plus complete nonnegative distribution is sufficient;no mandatory purchases,income entries,categories,net explanation or suspense.
- Paid/reserve/savings/detail/transfer actions never auto-debit the observed bank balance. Full R/S persist even when F<0.
- Explicit nondefault CARRY/FRESH_START/DEFER;one fresh actual-check update after missed months;no invented end-month observations. History and report versions remain immutable.
- No app or real financial records exist;no legacy migration/repair subsystem is needed. Prior signed examples are archived documentation/rejection fixtures,not valid new input.

## HB-001 approval register — unresolved, no business rule changed

This historical heading is retained for existing links. D32..D35 changes the former signed-A rule; items marked Resolved, including Q-HB1-03 on 2026-11-04, are no longer open. Other listed items remain as shown.

| ID | Decision | Gate |
|---|---|---|
| Q-HB1-01 | Resolved:Accepted ADR0003 covers exact D36 safe-main formula and D37..D39 UX after owner-reported final independent review | HB-003 Done;runtime proof remains implementation work |
| Q-HB1-03 | **Resolved 2026-11-04, owner D45:** include HB-020 in MVP as P0; add first-run owned-account onboarding to confirmed recurring templates. Original P1-vs-MVP question is closed. | [D45](DECISIONS.md#hb-0191-budget-update-ux-and-hb-020-first-run-scope--2026-11-04); implementation still separately authorized |
| Q-HB2-01 | Resolved by re-Accepted corrected ADR0002 and owner-reported repeated independent review | HB-002 Done;runtime proof remains later |
| Q-HB2-02 | Simultaneous multi-source CARRY proposal composition only | Before generalized A;not a FRESH_START gate |
| Q-HB3-02 | Real negative bank observations/overdraft scope;no credit capacity inferred | Before any B<0 allocation feature |
| Q-HB3-03 | Separate historical-overspend feature if desired:baseline,evidence,presentation,and any later planning effect | Before such a feature;no automatic debt/carry mechanism |

Q-HB1-02 suspense/residual-source policy remains retired. Negative new A is forbidden by owner clarification,not a new product choice. Signed-source/target carry questions are retired below.

## HB-003 owner decisions

[D36](DECISIONS.md#all-period-safe-main-daily-limit--2026-11-01) selects option B:main safe daily guidance protects all existing selected reserves/savings across all periods regardless of due date,and preserves money allocated to other months. The budget guideline can be secondary only. These scope/display decisions are settled;do not ask the owner to choose warning-only main guidance or a shorter protection horizon again.

[Accepted ADR0003](adr/0003-daily-forecast-and-liquidity.md) derives T=E[current]+sum(max(A[p],E[p])) over other periods,L=B-T,safeAvailable=max(0,L),mainDaily=safeAvailable div remainingDays. Owner confirms final independent review and acceptance of this exact formula/proof/DTO and [liquidity scenarios](../tests/scenarios/phase-01/hb-003-safe-liquidity.md);the final owner acceptance now includes the mathematics. At B10000,A Nov10000/Dec0,R Dec20000,obligation shortage10000 and main daily0 are owner-confirmed behavior.

[D37..D39](DECISIONS.md#hb-003-stale-data-and-informational-warnings--2026-11-01) resolves the final owner UX choices:display old valid-state safe estimates with true dates/old-data labels;warnings are informational,no acknowledgment/view blocking/repeated consent;reminder iff Berlin civil age>=7. Equal overlapping shortage amounts are grouped once with their meanings,different comparisons are not added. Financial actions retain explicit consent.

Q-HB1-01 is resolved within HB-003:the formula,proof,contract and scenarios are Accepted after owner-reported final independent review;HB-003 is Done. No owner product question remains within this completed scope. Multi-source CARRY,overdraft allocation and historical-overspend questions stay outside this scope. No new data/push/background infrastructure is needed;HB-004 not started.

## HB-002 review questions

| ID | Current disposition |
|---|---|
| Q-HB2-01 | Resolved:corrected contracts re-Accepted after owner-reported repeated independent review. Original acceptance and immutable reports/cutoffs are preserved. |
| Q-HB2-02a | Multiple-source CARRY composition remains open. Reject unsupported requests atomically with OWNER_POLICY_REQUIRED;never auto-select B. |
| Q-HB2-02b | RETIRED:negative source A is invalid new cash input,not an eligible future signed-carry policy. Negative source F alone does not block ordinary carry. |
| Q-HB2-02c | RETIRED:negative target/unrelated A is invalid anywhere in a new vector. It cannot be preserved as valid cash because it is outside the write set. |

FRESH_START remains explicit and available after several missed months,preserving every unpaid/savings identity and all historical revisions. New vectors must be nonnegative and sum to fresh actual B;no expected-income or historical-deficit posting. Invalid sums,authorization,stale revisions,omitted earmarks and negative A still reject without partial writes. [HB2 scenarios](../tests/scenarios/phase-01/hb-002-month-closing-and-corrections.md).
