# HB-030 — Упрощение старта месяца, подтверждений и обзора повторяющихся платежей

**Статус:** Done · **Приёмка владельцем: 2026-12-07** (независимое ревью R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `acf7ad34625799cde51f8616dc3310beaa10d9db3050d4d876c8b66901b0f22c`; авторизована финализация и релизный гейт на GitHub) · **GitHub Issue:** [#36](https://github.com/strakhovdenya/home-budget/issues/36) · **Приоритет:** P1 · **Фаза:** post-MVP usability (Phase 2 follow-up)  
**Зависимости:** `HB-019.1`, `HB-020`, `HB-028`, `HB-029` (все Done / Owner Accepted).  
**Нормативные источники:** [AGENTS.md](../../AGENTS.md), [GEMINI.md](../../GEMINI.md), [BUSINESS_RULES.md](../BUSINESS_RULES.md) (`BR-01`..`BR-08`, `BR-10`, `BR-11`), [DECISIONS.md](../DECISIONS.md) (`D23–D45`, `D55–D57`, `D62`), [ADR0001](../adr/0001-checkpoints-and-allocations.md), [ADR0002](../adr/0002-month-closing-and-corrections.md), [ADR0003](../adr/0003-daily-forecast-and-liquidity.md), [ARCHITECTURE.md](../ARCHITECTURE.md), [DATA_MODEL.md](../DATA_MODEL.md), [UX.md](../UX.md), [OPEN_QUESTIONS.md](../OPEN_QUESTIONS.md#hb-017-planning-review--2026-11-03) (`Q-HB17-03`), [hb-028-single-entry-allocation-ux.md](hb-028-single-entry-allocation-ux.md), [hb-029-compact-obligations-savings-ux.md](hb-029-compact-obligations-savings-ux.md).  
**Контракт сценариев:** [hb-030-guided-month-start-ux.md](../../tests/scenarios/phase-01/hb-030-guided-month-start-ux.md).

> [!IMPORTANT]
> **OWNER ACCEPTANCE (2026-12-07):** Владелец утвердил реализацию R3 по итогам независимого ревью ZIP (**APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `acf7ad34625799cde51f8616dc3310beaa10d9db3050d4d876c8b66901b0f22c`) и разрешил финализацию документации, коммит, push, PR, ожидание обязательных проверок GitHub Actions (`CI` + `docs-check`) и squash merge при сохранении ручного promotion в Vercel за владельцем. Без изменений `src/domain/**`, `src/infrastructure/**`, `drizzle/**`, `src/app/page.tsx`, `src/app/update-budget/page.tsx`, `budget-draft-provider.tsx`, `app-shell.tsx` и `tests/auth-boundaries.test.ts`.

---

## 1. Обязательные архитектурные ограничения владельца и границы изменений

1. **Никаких изменений БД и persistence:** без миграций `drizzle/*`, новых таблиц, `aggregateSchemaVersion: 2` или флагов прогресса/первого входа.
2. **Никаких изменений финансового ядра (`src/domain/**`):** без правки формул (`D36`, `F = A - R - S`), валидаторов (`parseBudgetDraft`, `parseTransition`, `parseObligationBatch`, `planBudgetUpdate`, `planAllocationChange`), режима `PREVIEW` в доменных валидаторах, `originalEvidence`, `transfer_proposals` или ослабления серверных проверок.
3. **Оркестрация на уровне `app/` (read-only wiring) и `features/` (presentation) поверх существующих команд:** `BUDGET_UPDATE`, `PERIOD_TRANSITION`, `TEMPLATE_ACCEPT`, `TEMPLATE_DECLINE`, `MONTH_CLOSE`.

### Оценка автоматического предпросмотра (`live preview`) и честный компромисс
- **Почему автоматический серверный `preview` на ввод символов НЕ добавляется под этими ограничениями:**
  1. Текущий `actions.preview()` в [budget-update-repository.ts](../../src/infrastructure/db/budget-update-repository.ts#L130-L152) вызывает неизменяемые [`parseBudgetDraft`](../../src/domain/budget-update/validation.ts#L31) (`completeVectorConfirmed === true`), [`parseTransition`](../../src/domain/transitions/validation.ts#L30) и [`parseObligationBatch`](../../src/domain/obligations/validation.ts#L51), а при `isTransition` **записывает строку в `transfer_proposals`**. Вызов `preview()` на ввод символов привёл бы либо к фиктивному проставлению согласий до клика пользователя, либо к спаму записей `transfer_proposals` в PostgreSQL.
  2. Вычисление `BudgetReview` на клиенте дублировало бы финансовые формулы в React (запрещено [ARCHITECTURE.md](../ARCHITECTURE.md#L229)) и требовало бы передачи всей истории позиций/порядка в браузер.
  3. Добавление нового порта `simulate` в `BudgetUpdateRepository` ([ports.ts](../../src/domain/budget-update/ports.ts)) затрагивает `src/domain/**` и вынуждает искусственно подставлять `completeVectorConfirmed: true` для вызова `planBudgetUpdate`.
- **Осознанный компромисс (без изменения финансового ядра):**
  - В интерфейсе **сохраняется одно явное действие предпросмотра (`preview`)**, после которого сервер возвращает авторитетный `BudgetReview`, а затем пользователь нажимает финальную кнопку подтверждения (`confirm`).
  - При этом **до нажатия `preview` на самой форме уже отображается всё производное содержание из `UpdateSeed`** (актуальный/предыдущий остаток `B`, распределение `A`, переносимые `O`/`S`, обнуляемые прошлые `A`, сохраняемые будущие `A`), а **отдельные standalone-чекбоксы в рутине полностью убираются** через корректную группировку внутренних флагов под явно сформулированной кнопкой действия!
  - *(Ограничение дизайна, зафиксированное открыто: при сохранении `src/domain/**` без изменений мгновенный `ввёл остаток -> сразу увидел безопасный дневной лимит D36 без клика` невозможен без новой read-only проекции; пользователь видит введённый `B` и распределение `A` сразу, а авторитетный `D36` и `До/После` — по одному явному клику «Проверить и продолжить» -> «Сохранить».)*

---

## 2. Классификация всех внутренних флагов согласия (3 категории)

Без изменения серверных контрактов **ни один внутренний boolean не должен порождать лишний видимый чекбокс**, если решение однозначно выражено действием пользователя или безопасно выводится из данных.

- **Строгость `makeBudgetCommand` и синхронная подстановка при клике `preview()`:**
  - В `initialForm` все 8 флагов остаются `false` и сбрасываются при любой правке (`change`), перезагрузке базы (`reload`) или смене `scopeKey`.
  - `makeBudgetCommand(seed, form, locale, requestId)` сохраняет свой строгий контракт для прямых модульных/негативных тестов (кроме удаления UI-проверки `ORDER_ACKNOWLEDGEMENT_REQUIRED`).
  - Отдельная чистая функция `withExplicitPreviewConsents(seed, form, locale)` вызывается **синхронно только в момент явного клика кнопки предпросмотра (`preview()`)**, ортогонально (независимо для ветки перехода и ветки оплаты) формируя снимок формы с применимыми согласиями, после чего `parseBudgetDraft(command.payload)` и `actions.preview(command)` получают неизменяемую команду; `confirm()` отправляет **строго** тот объект, который вернул `preview()`.

### Категория A — Технические/структурные параметры (выводятся безопасно, 0 чекбоксов)
1. **`dayPlacement` (повторное обновление за тот же день, бывший `orderAcknowledged`):**
   - Проверка кода показала ([hb-020-implementation-verification.md](hb-020-implementation-verification.md#L53), [placement.ts](../../src/domain/checkpoints/placement.ts#L12)): `orderAcknowledged` отсутствует в `src/domain/**`, `src/infrastructure/**`, `BUSINESS_RULES.md` и `ADR0001..0003`. Сервер проверяет только структурный `placement` (`expectedOrderingRevisionId`, `afterPositionId`, `beforePositionId: null`), который однозначно строится из `seed.placement` при `observedDate === seed.today`, сохраняет `DAY_ORDERING` и защищён от гонок (`STALE_REVISION` / `ORDERING_CONFLICT`).
   - **Решение (`Q-HB30-04`):** убрать standalone-чекбокс `orderAcknowledged` из всех обычных (и повторных дневных) обновлений; выводить короткую информационную строку о порядке записи при `seed.placement !== null && observedDate === seed.today`.
2. **`unchangedBalanceAcknowledged = false` при изменившемся остатке (`TRACKED_CARD`):**
   - По [`planBudgetUpdate`](../../src/domain/budget-update/planning.ts#L82-L85) флаг `unchangedBalanceAcknowledged` не требуется только тогда, когда на сервере `prior?.balanceCents !== actual.balanceCents` и все оплаты имеют `source === 'TRACKED_CARD'`.
   - **Уточнённое правило доказанного предшественника (`priorKnown`):** так как `UpdateSeed.placement` загружается только для `seed.today` ([budget-update-repository.ts](../../src/infrastructure/db/budget-update-repository.ts#L126)), `seed.bank` гарантированно является предшествующим чекпоинтом `prior` **только когда** `seed.bank !== null && (form.observedDate === seed.today || form.observedDate > seed.bank.observedDate)`.
   - С учётом этого чекбокс `BR-02` скрывается (`unchangedBalanceAcknowledged: false`, `bankAffirmed: true` выставляется явно кнопкой оплаты) **исключительно если** одновременно выполнены: `priorKnown`, `!form.reuse`, `actualCents !== null && actualCents !== BigInt(seed.bank.balanceCents)`, и все правки оплаты (`paidEdits`, т.е. **только** `e.kind === 'OBLIGATION' && ['PAID', 'PARTIAL_SETTLEMENT'].includes(e.action)`) имеют `source === 'TRACKED_CARD'`. При невалидном/пустом балансе (`actualCents === null`) или отсутствии `priorKnown` чекбокс не скрывается.

### Категория B — Явные финансовые решения, захватываемые явно названной кнопкой действия (ортогонально)
> *Тексты кнопок и предпросмотровой сводки формируются точно под выбранный режим, без пустого `{B}` при невалидном вводе и без приписывания поведения одного режима другому. Переход и разрешённая оплата несвязанной сущности (`D-10`) комбинируются ортогонально.*

1. **Обычное обновление (`mode === ''`, `!reuse`):**
   - **0 чекбоксов** без оплат (и при оплате `TRACKED_CARD` с изменившимся доказанным `B`).
   - Кнопка `preview`:
     - без оплат: `Проверить обновление: остаток {B}` (при невалидном `B`: `Проверить обновление`);
     - с оплатой `TRACKED_CARD` и изменившимся `B`: `Проверить оплату и новый остаток {B}`;
     - при активном чекбоксе `BR-02`: `Проверить оплату и подтверждённый остаток {B}`.
   - Кнопка `confirm`: `Сохранить остаток {B}` / `Подтвердить оплату и остаток {B}`.
2. **Переход месяца (`FRESH_START` / `CARRY` / `DEFER`) и редкий `REDISTRIBUTE`:**
   - **`FRESH_START` (всегда `ACTUAL_CHECK`):** `withExplicitPreviewConsents` выставляет `vectorConfirmed: true`, `fundingConfirmed: true`, `nonCarryConfirmed: true`; `futureConfirmed` берётся только из явного чекбокса (если изменены будущие `A`).
     - Кнопка `preview`: `Проверить начало {targetMonth}: обнулить {pastCount > 0 ? pastList : '—'}` (с точным указанием числа переносимых `O/S`, а при несвязанной оплате — с добавлением `и оплату`);
     - Финальная кнопка `confirm`: `Подтвердить начало {targetMonth} ({B})`.
   - **`CARRY` с новой проверкой (`!reuse`):** `withExplicitPreviewConsents` выставляет `vectorConfirmed: true`, `fundingConfirmed: true`, `nonCarryConfirmed: false`.
     - Кнопка `preview`: `Проверить перенос из {sourceMonth} и новый остаток {B}` (для переносимых `O/S` из выбранного `sourceMonth`);
     - Финальная кнопка `confirm`: `Подтвердить перенос из {sourceMonth} ({B})`.
   - **`CARRY` с сохранённой проверкой (`reuse === true`):** переносит 1 источник `form.source` без новой проверки карты (`REUSE_CONFIRMED`).
     - Кнопка `preview`: `Проверить перенос из {sourceMonth} без новой проверки карты (остаток {seedB})`;
     - Финальная кнопка `confirm`: `Подтвердить перенос из {sourceMonth} (остаток {seedB})`.
   - **`DEFER`:** не переносит финансирование и старые `A` автоматически (`fundingRefs = []`, `fundingConfirmed: false`, `nonCarryConfirmed: false`, `transitionConfirmed: true`), оставляет существующее финансирование на месте и сохраняет текущую семантику явно подтверждаемого редактирования полного вектора распределений (сумма неотрицательных строк по месяцам должна равняться `B`).
   - **`REDISTRIBUTE` (`reuse === true && !mode`):** `vectorConfirmed: true`, а `fundingUnchangedAcknowledged` остаётся явным чекбоксом в Категории C.
     - Кнопка `preview`: `Проверить перераспределение без проверки карты (остаток {seedB})`, `confirm`: `Сохранить распределение (остаток {seedB})`.
3. **Авто-раскрытие блока распределений (`H2`):**
   - Поля распределения по месяцам сворачиваются в 1 строку **только** когда `canAutoSyncForm(seed, form)` активно и валидно (`!autoSyncPausedByInvalidBalance && freshStartInsufficientAmount === null && !/^(allocation|period)-/.test(fieldError)`).
   - При любом ручном режиме (`HB30-S01(b)` с будущими строками, `CARRY`, `DEFER`, `reuse`, `manualVectorEdited`, `autoBlockedByReload`, ретроспективной дате) или при ошибке валидации вектора/нехватке `B` для будущих строк поля распределения **автоматически раскрываются**, чтобы пользователь сразу видел суммы и ошибка/фокус на поле не терялись.
4. **Двухшаговый сценарий `D44` (`OBLIGATION` и `SAVING`) и граница памяти `Q-HB17-03`:**
   - Если в `form.edits` при `FRESH_START` или `CARRY` присутствует любая сущность (`OBLIGATION` или `SAVING`), чьё финансирование переносится (`moving`), до отправки показывается упреждающее предупреждение `D44` с одной кнопкой **«Убрать из шага 1 и подготовить шаг 2 после сохранения»** (запоминает эту конкретную правку пользователя **только в памяти клиентской сессии** и удаляет её из шага 1; при отказе сервера `SAME_IDENTITY_COMPOUND_NOT_SUPPORTED` черновик сохраняется как раньше, с той же кнопкой разделения).
   - **Никакого списка кнопок для всех перенесённых счетов:** после подтверждённого `receipt` шага 1 показывается ровно **одно** контекстное действие для сохранённой ранее правки пользователя (например: **`Перейти ко 2-му шагу: Оплата «Аренда»`**).
   - По нажатию этой кнопки экран вызывает `actions.load()` для получения **свежего авторитетного `nextSeed`**, проверяет наличие и допустимый статус сущности (`UNPAID`/`ACTIVE`) с её новой `id`, открывает чистую форму `initialForm(nextSeed)` с предзаполненной правкой и **никогда** не отправляет 2-й коммит автоматически. При сбое `actions.load()` честно оставляет видимым успешный `receipt` шага 1 и сообщает, что шаг 2 **не выполнен**.
   - **Граница `Q-HB17-03`:** как и остальные несохранённые данные формы и `original.current` (`requestId` при `COMMIT_OUTCOME_UNKNOWN`), намеченная правка шага 2 удерживается **только в памяти смонтированной SPA-сессии** (`BudgetDraftProvider`) при переключении маршрутов и **НЕ сохраняется** при полной перезагрузке страницы или сбое браузера (после полной перезагрузки форма заново загружает фактическое состояние сервера без ложных обещаний восстановления).

### Категория C — Исключительные подтверждения, требующие отдельного чекбокса
Сохраняются ровно **3** условных standalone-чекбокса — только когда ситуация действительно исключительна:
1. **Оплата при неизменном `B`, вне карты или с неизвестным предшественником (`BR-02`):**
   - Показывается **только** если `paidEdits.length > 0` и не выполнены условия безопасного скрытия из п. A.2 (`!priorKnown`, `form.reuse`, `actualCents === null`, `actualCents === BigInt(seed.bank.balanceCents)` или есть `paidEdit.source === 'OUTSIDE_TRACKED_CARD'`).
   - Если `!priorKnown` (например, ретроспективная дата), предупреждение формулируется **честно без утверждения о неизменности `B`**: *«Для выбранной даты предыдущая проверка карты не определена. Подтвердите, что фактический остаток {B} проверен и актуален для оплаты»*.
   - При наличии `OUTSIDE_TRACKED_CARD` поле `reason` автоматически раскрывается/показывается рядом (с понятной подсказкой, что по правилам сервера оплата вне карты допустима только при неизменном остатке карты и заполненной причине, иначе `makeBudgetCommand` / сервер вернут `PAYMENT_CONFIRMATION_REQUIRED`).
   - **1** обязательный чекбокс синхронно выставляет `bankAffirmed` и `unchangedAcknowledged`.
2. **Явное изменение будущих распределений при `FRESH_START` (`D41`):**
   - Вычисляется по объединению всех будущих периодов (`p > target`) из `seed.allocations` и `form.allocations` через точное сравнение в `bigint` центах (включая добавление новой или удаление прежней будущей строки; строковое различие вроде `"100"` vs `"100,00"` не вызывает ложного срабатывания).
   - Показывается **1** чекбокс со списком конкретных изменений (`янв. 2027: 100,00 € -> 50,00 €`), выставляющий `futureEdits[].explicitConsent: true`. В `message(code)` добавляется явная обработка `FUTURE_ALLOCATION_REVIEW_REQUIRED` с переводом и фокусом на чекбокс.
3. **Перераспределение без новой проверки карты (`reuse === true && !form.mode`, `REDISTRIBUTE`):**
   - Скрыто в свёрнутом раскрытии «Другие действия».
   - **1** чекбокс (*«Меняю только распределение по месяцам; финансирование обязательств и накоплений не меняется»*), выставляющий `fundingUnchangedAcknowledged: true`.

---

## 3. Независимая оценка замечаний финального и предыдущего ревью

| Замечание | Статус | Обоснование и решение в обновлённом плане |
|---|---|---|
| **`H1`: композиция чтения, `NO_ACCOUNT` / `auth-boundaries.test.ts`, пул БД и `management-page.tsx`** | **AGREED** | Убраны вызовы `loadTemplates` с `src/app/page.tsx` и `src/app/update-budget/page.tsx` (эти файлы не меняются совсем, `NO_ACCOUNT` и `auth-boundaries.test.ts` сохранены нетронутыми); на `/obligations` предзагруженный `management.list` передаётся через `src/app/management-page.tsx` без дублирования запросов. Отдельно разграничены **доказанные лишние запросы** (до двух `readProjectionContext` + `verifyTemplateHistory` в `loadTemplates` и повторный `management.list`) и **неизмеренное насыщение пула `max: 3`** (`client.ts:14` остаётся структурным ограничением без заявлений о замеренном отказе). |
| **`H2`: семантика режимов перехода, `withExplicitPreviewConsents`, `D-10`, авто-раскрытие вектора и `futureChanged`** | **AGREED** | Разделены формулировки для `FRESH_START`, `CARRY` (`ACTUAL_CHECK` vs `REUSE_CONFIRMED`), `DEFER` и `REDISTRIBUTE`; добавлена синхронная ортогональная обёртка `withExplicitPreviewConsents` (сохраняя строгий `makeBudgetCommand` для негативных тестов и поддержку `D-10`); добавлено авто-раскрытие полей вектора при ручных режимах/ошибках; сравнение `futureChanged` переведено на объединение периодов в `bigint` центах и добавлен обработчик `FUTURE_ALLOCATION_REVIEW_REQUIRED`. |
| **`M1`: перезагрузка `seed` перед Шагом 2 `D44` (для `OBLIGATION` и `SAVING`)** | **AGREED** | Зафиксировано требование успешного `receipt` Шага 1 + свежего `actions.load()` перед подготовкой Шага 2; охвачены оба вида (`OBLIGATION` и `SAVING`); показывается **одно** контекстное действие для конкретной ранее намеченной правки пользователя (без списка кнопок для всех счетов); при сбое `load()` честно фиксируется успех Шага 1 и невыполнение Шага 2. |
| **`M2`: `priorKnown`, невалидный `B`, `paidEdits`, `OUTSIDE_TRACKED_CARD` `reason` и `HB30-S04c`** | **AGREED** | Уточнён строгий предикат `priorKnown` (`observedDate === seed.today \|\| observedDate > seed.bank.observedDate`), учтён `actualCents !== null`, фильтрация только по `PAID`/`PARTIAL_SETTLEMENT`, авто-показ/фокус `reason` для `OUTSIDE_TRACKED_CARD`, честный текст для `!priorKnown` и полный `GIVEN` в `HB30-S04c`. |
| **`M3`: 5 пропущенных E2E-файлов взаимодействия** | **AGREED** | Добавлены `tests/e2e/support/layout-journey.ts`, `tests/auth-e2e/auth.spec.ts`, `tests/layout-e2e/accessibility.spec.ts`, `tests/onboarding-e2e/onboarding.spec.ts`, `tests/finance-e2e/finance.spec.ts` с адаптацией только шагов кликов/селекторов и сохранением всех финансовых, auth и a11y утверждений. |
| **`M4`: плотность `/obligations` на `320×640` и устаревание счётчика/подсказок** | **AGREED** | Отдельная `Paper`-панель и динамический счётчик убраны; вместо них в существующую строку кнопок заголовка `ManagementScreen` (`kind === 'OBLIGATION'`) интегрирована компактная кнопка-якорь `Предложения ↓` (`#monthly-offers`) без общего стейта синхронизации; одноимённая подсказка активного долга ограничена `status === 'UNPAID'` с проверкой `activeObligations.revision === seed.revision`. |
| **`L1` + предыдущие `HB30-S01`, `HB30-S04`, `HB30-S05`** | **AGREED** | «Коммит 6» переименован в независимую фикстуру `HB30-S01a`; в `HB30-S02` дописаны точные числа веток B и C (`DEFER`/`CARRY`); сохранены защита будущих строк `HB-028`, раздельная проверка `D44` и неискажённые коды `STALE_REVISION` / `ORDERING_CONFLICT`. |

---

## 4. Пользовательские пути, сравнение «До / После» и вайрфреймы

### Сравнение взаимодействий

| Сценарий | Сейчас (`main`) | После `HB-030` |
|---|---|---|
| **Обычное обновление `B`** (в т.ч. 2-е+ за день) | Ввод `B` + `vectorConfirmed` + (`orderAcknowledged`) + `Проверить` + `Подтвердить` (**4–5 действий, 1–2 чекбокса**) | Ввод `B` -> `Проверить обновление: остаток X €` -> `Сохранить остаток X €` (**3 действия, 0 чекбоксов**) |
| **Старт месяца (`FRESH_START`, без правки будущих `A`)** | Скролл вниз, риск сбить авто-`HB-028`, **4 чекбокса** + `Проверить` + `Подтвердить` | Ввод `B` -> `Начать с актуального остатка` -> `Проверить начало...` -> `Подтвердить начало...` (**0 чекбоксов**; **+1** условный, только если будущие `A` изменены в центах) |
| **Оплата с изменившимся `B` (`TRACKED_CARD`)** | Ввод `B` + правка + **3 чекбокса** + `Проверить` + `Подтвердить` | Ввод `B` + правка -> `Проверить оплату и новый остаток X €` -> `Подтвердить оплату и новый остаток X €` (**0 чекбоксов** при `priorKnown`) |
| **Оплата с неизменным `B` / `OUTSIDE_TRACKED_CARD` / `!priorKnown` (`BR-02`)** | Ввод + правка + **3 чекбокса** + `Проверить` + `Подтвердить` | Предупреждение (+ `reason` вне карты) + **1** чекбокс `BR-02` + `Проверить оплату и подтверждённый остаток X €` -> `Подтвердить...` |
| **Уже оплаченный старый счёт (`D44`)** | Постфактум отказ `SAME_IDENTITY_COMPOUND_NOT_SUPPORTED` | Упреждающее предупреждение -> Шаг 1 (`FRESH_START`/`CARRY`, **0 чекбоксов**) -> 1 кнопка для намеченной правки -> `actions.load()` -> Шаг 2 (`BR-02`) |
| **Ежемесячные предложения (`/obligations`)** | Скрыты под списком, без контекста старого долга | Компактная кнопка `Предложения ↓` в заголовке `ManagementScreen` + актуальная по `revision` пометка `UNPAID` + подсказка `DECLINE` |

### Синтетический числовой оракул
- **Старт (`2026-12-06`, 26 дней):** `B = 100000` (`20.11.26`), `A = { нояб.: 90000, янв. 2027: 10000 }`, `O1` (`Аренда`, нояб., `50000`), `O2` (`Интернет`, нояб., `4500`), `S1` (`Ноутбук`, нояб., `15000`). До действий `safeAvailable = 0`, `safeDailyLimit = 0`.
- **Коммит 1 (`FRESH_START`, `B = 90000`):** `A = { нояб.: 0, дек.: 80000, янв. 2027: 10000 }`, `R['2026-12'] = 54500`, `S['2026-12'] = 15000`, `F['2026-12'] = 10500`, `safeAvailable = 10500`, `safeDailyLimit = floor(10500 / 26) = 403` (`4,03 €`).
- **Коммит 2 (Шаг 2 `D44`: `O1` `PAID` в тот же день `2026-12-06`, неизменный `B = 90000`, 1 чекбокс `BR-02`, 0 чекбоксов `orderAcknowledged`):** `B = 90000`, `R['2026-12'] = 4500`, `F['2026-12'] = 60500`, `safeDailyLimit = floor(60500 / 26) = 2326` (`23,26 €`).
- **Коммиты 3–5 (`/obligations`):** `ACCEPT` `Аренда` (`50000`) + `ACCEPT` `Интернет` (`4500`) + `DECLINE` `Садик` (`5000`) -> `R['2026-12'] = 59000`, `F['2026-12'] = 6000`, `safeDailyLimit = floor(6000 / 26) = 230` (`2,30 €`).
- **Независимая фикстура `HB30-S01a` (без будущих строк при `2026-12-07`, `25` дней, `A_prev = { дек.: 90000 }`, `R = 59000`, `S = 15000`, новый `B = 85000`):** `A = { дек.: 85000 }` -> `F = 11000`, `safeDailyLimit = floor(11000 / 25) = 440` (`4,40 €`).

### Вайрфреймы (Десктоп `1280×900` и Мобильный `320×640`)

#### Вайрфрейм 1 — Рутинное обновление (без будущих строк `HB-028`, `1280×900` и `320×640`) — 0 чекбоксов
```text
Обновить бюджет                                [ ← К обзору ]
┌───────────────────────────────────────────────────────────┐
│ Остаток карты сейчас, EUR   (Было: 900,00 € · 06.12.2026) │
│ [ 850.00                     ]  Дата: [ 2026-12-07      ] │
│ (Если 2-е обновление за день: Запись пойдёт следующей)    │
│ Распределение на дек. 2026: 850,00 € (авто по остатку)    │
│ (При HB30-S01(b)/ошибке вектора поля раскрываются сами!)  │
└───────────────────────────────────────────────────────────┘
▸ Добавить изменение обязательства, накопления или другие действия

[ Проверить обновление: остаток 850,00 € ]   ← 0 чекбоксов!

--- После клика (серверный BudgetReview) ---
┌───────────────────────────────────────────────────────────┐
│ Проверка — ещё не сохранено                               │
│ Остаток карты: 900,00 € -> 850,00 € · дек. 2026: 850,00 € │
│ Свободно в дек.: 110,00 € · Резервы: 590 € · Накоп.: 150 €│
│ Безопасный дневной лимит: 4,40 € (на 25 дн.)              │
│ [ Сохранить остаток 850,00 € ]   [ Изменить ]             │
└───────────────────────────────────────────────────────────┘
```

#### Вайрфрейм 2 — Старт нового месяца (`320×640`, `FRESH_START`) — 0 чекбоксов (1 только при правке будущих `A`)
```text
Обновить бюджет
┌─────────────────────────────────┐
│ Остаток карты сейчас, EUR       │
│ Было: 1 000,00 € (20.11.2026)   │
│ [ 900.00                      ] │
│ Дата: [ 2026-12-06            ] │
├─────────────────────────────────┤
│ Начало декабря 2026             │
│ [✓ Начать месяц с актуального   │
│    остатка ]                    │  <- автозаполнение HB-028:
│ • Обнулятся: нояб. (900€ -> 0€) │     нояб.: 0, дек.: 800, янв.: 100
│ • Перейдут в дек. 2026:         │
│   Аренда 500€, Интернет 45€,    │
│   Ноутбук 150€                  │
│ • Будущее сохранится: янв. 100€ │
│ ▸ Другие варианты (перенос/     │
│   отложить)                     │
└─────────────────────────────────┘
▸ Распределение (дек.: 800,00 € ·
  янв. 2027: 100,00 €)   (раскроется само при ручном режиме/ошибке)
▸ Обязательства и накопления
(Только если вручную изменены будущие A в центах:)
[ ] Подтверждаю изменение янв. 2027:
    100,00 € -> 50,00 €

[ Проверить начало дек. 2026:
  обнулить нояб., перенести 3 ]      ← 0 лишних чекбоксов!

--- После клика (BudgetReview + 1 финальное подтверждение) ---
┌─────────────────────────────────┐
│ Проверка перехода — не сохранено│
│ Карта: 1 000,00 € -> 900,00 €   │
│ Свободно в дек.: 105,00 €       │
│ Дневной лимит: 4,03 € (26 дн.)  │
│ [ Подтвердить начало дек. 2026  │
│   (900,00 €) ]                  │
│ [ Изменить ]                    │
└─────────────────────────────────┘
```

#### Вайрфрейм 3 — Оплата с неизменным `B` (Шаг 2 `D44`, `320×640`) и `/obligations`
```text
--- Шаг 2 (одна кнопка для намеченной ранее правки, после load()) ---
┌─────────────────────────────────┐
│ Аренда (нояб. 2026): Оплата     │
│ Остаток карты: [ 900.00 ]       │
│ ⚠ Остаток 900,00 € не изменился │ (при !priorKnown — честный текст
│                                 │  без утверждения о неизменности B)
│ [ ] Подтверждаю: карта проверена│ <- Единственный чекбокс (BR-02)
│     и остаток 900,00 € актуален │ (+ причина, если вне карты)
│ [ Проверить оплату и            │
│   подтверждённый остаток 900€ ] │
└─────────────────────────────────┘

--- /obligations (320×640) — плотность HB-029 сохранена ---
Обязательства
[Создать] [Обновить] [Предложения ↓]  <- без отдельной Paper-панели и счётчика!
...список обязательств HB-029 (1 полная / 2 видимых карточки на 320px)...
--- #monthly-offers ---
┌─────────────────────────────────┐
│ Интернет · дек. 2026            │
│ ℹ Уже есть активный счёт        │ (показ только при matching revision)
│   «Интернет» (исх. нояб.,       │
│   фин. нояб. · 45,00 €).        │
│   Будет создан новый за дек.    │
│ Сумма: [ 45.00 ]                │
│ [ Добавить за дек. 2026 ]       │
│ [ Не добавлять за этот месяц ]  │
│ [ Позже ]                       │
└─────────────────────────────────┘
```

---

## 5. Точный список предлагаемых файлов (без изменений `domain/` и `infrastructure/`)

1. **`src/app/` (только минимальная read-only композиция на `/obligations`, без advisory lock закрытия):**
   - [src/app/obligations/page.tsx](../../src/app/obligations/page.tsx) и [src/app/management-page.tsx](../../src/app/management-page.tsx) — единый проход `resolveDashboardAccount()` и `management.list(accountId)` при рендере `/obligations` (опциональные `resolvedAccount` и `preloadedList` в `ManagementPage`) + передача в `TemplateScreen` только активных (`UNPAID`) обязательств с `scopeKey` и `revision` без дублирования запросов (`/savings` и `auth-boundaries.test.ts` не затрагиваются).
   - *(Файлы `src/app/page.tsx` и `src/app/update-budget/page.tsx` **НЕ изменяются** — `NO_ACCOUNT`, `auth-boundaries.test.ts` и пул БД остаются нетронутыми.)*
2. **`src/features/` (presentation-оркестрация):**
   - [src/features/dashboard/presentation.ts](../../src/features/dashboard/presentation.ts), [src/features/dashboard/dashboard-screen.tsx](../../src/features/dashboard/dashboard-screen.tsx) — вычисление `hasUnresolvedPast` чисто из уже загруженного `AccountEstimate` в `dashboardPresentation` и компактный производный ориентир начала месяца на `/` (`CURRENT` только при `MONTH_REVIEW_REQUIRED || hasUnresolvedPast`) с прямой ссылкой на `/update-budget` и `/obligations#monthly-offers` без отдельного чтения шаблонов.
   - [src/features/budget-updates/presentation.ts](../../src/features/budget-updates/presentation.ts), [src/features/budget-updates/update-budget-screen.tsx](../../src/features/budget-updates/update-budget-screen.tsx) — классификация согласий (раздел 2), синхронная ортогональная обёртка `withExplicitPreviewConsents`, точные подписи для 5 режимов, автоматический `dayPlacement`, уточнённый `priorKnown` + `actualCents !== null`, авто-раскрытие полей вектора и причины `OUTSIDE_TRACKED_CARD`, точное сравнение будущих `A` в `bigint` центах + `FUTURE_ALLOCATION_REVIEW_REQUIRED`, двухшаговое ведение `D44` (для `OBLIGATION` и `SAVING`) со свежим `actions.load()` для одной намеченной правки и статическая ссылка `/obligations#monthly-offers` после перехода.
   - [src/features/management/management-screen.tsx](../../src/features/management/management-screen.tsx) — компактная кнопка-якорь `#monthly-offers` (`Предложения ↓`) в существующей строке кнопок заголовка для `kind === 'OBLIGATION'` (без нового баннера, без счётчика и без общего стейта синхронизации).
   - [src/features/recurring/template-screen.tsx](../../src/features/recurring/template-screen.tsx) — `id="monthly-offers"`, опциональный `activeObligations` со строгой проверкой `revision === seed.revision` для чисто информационной пометки одноимённых `UNPAID` счетов и подсказка `DECLINE`.
3. **Локализация и тесты (только после отдельной авторизации):**
   - `src/shared/i18n/messages/{ru,de,en}.json` — симметричные ключи.
   - Новый файл `tests/hb030-month-start-ui.test.tsx`; согласованная адаптация только шагов кликов и селекторов удалённых чекбоксов/кнопок в UI- и E2E-тестах (`tests/update-budget.test.tsx`, `tests/hb0191-ui.test.tsx`, `tests/hb028-single-entry.test.tsx`, `tests/budget-draft-lifecycle.test.tsx`, `tests/hb020-ux-presentation.test.ts`, `tests/e2e/support/finance-proof.ts`, `tests/e2e/support/layout-journey.ts`, `tests/auth-e2e/auth.spec.ts`, `tests/layout-e2e/accessibility.spec.ts`, `tests/onboarding-e2e/onboarding.spec.ts`, `tests/finance-e2e/finance.spec.ts`) без ослабления финансовых, auth, history и негативных проверок.
- **Не затрагиваются:** `src/app/page.tsx`, `src/app/update-budget/page.tsx`, `src/domain/**`, `src/infrastructure/**`, `drizzle/**`, `budget-draft-provider.tsx`, `app-shell.tsx`, `tests/auth-boundaries.test.ts`, `tests/integration/*`, `tests/management*`, `tests/hb020-ui.test.tsx`.

---

## 6. Пять критериев приёмки и семь групп тестов

### Acceptance Criteria (5)
1. **0 чекбоксов в рутинном обновлении и повторных обновлениях за день (`BR-01`, `BR-02`, `HB-028`):** сохраняются явный `preview` -> `confirm` и структурный `dayPlacement` (`ORDERING_CONFLICT`) без чекбоксов `vectorConfirmed` и `orderAcknowledged`, с защитой будущих строк `HB-028` и авто-раскрытием полей вектора в ручных/ошибочных состояниях.
2. **Минимум подтверждений для переходов и оплат без правки доменного ядра (`D41`, `D44`, `BR-02`):** раздельные точные тексты для `FRESH_START`, `CARRY` (`ACTUAL_CHECK` и `reuse`), `DEFER`, `REDISTRIBUTE` и ортогональное совмещение с оплатами (`D-10`); `futureConfirmed` только при реальной правке будущих `A` в центах; `unchangedAcknowledged` скрыт только при `TRACKED_CARD`, доказанном `priorKnown`, `!reuse` и `actualCents !== null && actualCents !== seed.bank.balanceCents`.
3. **Упрощённый путь старта месяца и двухшаговый `D44`:** блок перехода под вводом `B` без сбоя `HB-028`, упреждающее предупреждение `D44` (для `OBLIGATION` и `SAVING`) и 1 контекстная кнопка ко 2-му шагу после подтверждённого `receipt` и свежего `actions.load()`.
4. **Ориентир на `/` и компактный переход на `/obligations` (`D56`, `D57`, `HB-029`):** производный `CURRENT`-ориентир на `/` без чтения шаблонов и правок `src/app/page.tsx`; кнопка-якорь `#monthly-offers` в заголовке `ManagementScreen` сохраняет метрики `HB-029` без дублирования `management.list`; актуальные по `revision` информационные пометки одноимённых активных долгов в `TemplateScreen`.
5. **Безопасность, инварианты и `D62` QA:** `replay`, `STALE_REVISION`, `COMMIT_OUTCOME_UNKNOWN`, `originalEvidence` и `D36` сохранены полностью; `D62` mouse/touch QA на `1280×900` и `320×640` проходит в `RU`/`DE`/`EN`, `light`/`dark`.

### Test Groups (7)
1. Рутина без будущих строк (0 чекбоксов), авто-раскрытие и запрет автозаполнения `HB-028` при будущих строках (`HB30-S01`).
2. Старт месяца (`FRESH_START`/`CARRY` actual и `reuse`/`DEFER`), условный `futureConfirmed` в центах + `D-10` совмещённая оплата (`HB30-S02`).
3. Повторное обновление за тот же день (`dayPlacement`, `STALE_REVISION` и `ORDERING_CONFLICT` без подмены кодов) и `reuse` (`HB30-S03`).
4. Оплата при неизменном `B` (шаг 2 `D44` через `actions.load()` для обязательств/накоплений и обработка ошибки `load()`), при изменившемся `B` (`TRACKED_CARD`, 0 чекбоксов), `OUTSIDE_TRACKED_CARD` с причиной `reason` и ретроспективной дате с `!priorKnown` (`HB30-S04a`/`b`/`c`).
5. Старый долг (`UNPAID` + проверка `revision === seed.revision`) + одноимённое предложение на `/obligations`, `ACCEPT`/`DECLINE`/`Позже`, метрики `HB-029` без дубля `management.list` (`HB30-S05`).
6. Прерывание в SPA-сессии, `COMMIT_OUTCOME_UNKNOWN`, честное отсутствие восстановления черновика/оригинальной команды после полной перезагрузки браузера (`Q-HB17-03`), поздний вход (`ageDays >= 7`, пропущенные месяцы), неизменённость `NO_ACCOUNT` / `auth-boundaries.test.ts` на `/` и изоляция аккаунта (`HB30-S06`).
7. Практическая браузерная проверка `D62` (`1280×900` мышь, `320×640` touch, `RU`/`DE`/`EN`, `light`/`dark`) (`HB30-S07`).

---

## 7. Утверждённые решения планирования (`Q-HB30-01..Q-HB30-05` — APPROVED 2026-12-06)

> *Решения ниже утверждены по итогам независимого ревью плана (`APPROVED 0/0/0/2`, сняты оба Low-уточнения по `DEFER` и `Q-HB17-03`). Утверждение планирования переводит задачу в `Ready`, но **не** разрешает начало реализации.*

1. **`Q-HB30-01` · APPROVED (`2026-12-06`):** Сохранение одного явного шага `preview` -> `confirm` при полном удалении видимых чекбоксов в рутинном обновлении (`withExplicitPreviewConsents` синхронно фиксирует `completeVectorConfirmed` при клике кнопки действия, до `preview` выводятся производные данные из `UpdateSeed`), как осознанный компромисс без изменения `src/domain/**`, `transfer_proposals` и схемы БД.
2. **`Q-HB30-02` · APPROVED (`2026-12-06`):** Замена 3–4 пред-чекбоксов перехода месяца (`FRESH_START` / `CARRY` / `DEFER` с сохранением явного редактирования полного вектора без автопереноса финансирования) на конкретную сводку и раздельные тексты кнопок под каждый режим + одну финальную кнопку подтверждения под `BudgetReview`, показ чекбокса `D41` (`futureEdits[].explicitConsent`) только при изменении будущих `A` в центах и авто-раскрытие полей вектора при ручных режимах/ошибках.
3. **`Q-HB30-03` · APPROVED (`2026-12-06`):** Скрытие чекбокса `unchangedBalanceAcknowledged` только при `TRACKED_CARD`, доказанном `priorKnown` (`observedDate === seed.today || observedDate > seed.bank.observedDate`), `!reuse` и `actualCents !== null && actualCents !== seed.bank.balanceCents`; сохранение 1 чекбокса `BR-02` и честного текста предупреждения для неизменного `B`, `OUTSIDE_TRACKED_CARD` (с обязательным полем `reason`) или `!priorKnown` (включая шаг 2 `D44` и ретроспективную дату).
4. **`Q-HB30-04` · APPROVED (`2026-12-06`):** Полное удаление UI-чекбокса `orderAcknowledged` при повторном обновлении за тот же день с сохранением `dayPlacement`, `DAY_ORDERING`, `STALE_REVISION` и `ORDERING_CONFLICT` и отображением короткой информационной строки о порядке записи.
5. **`Q-HB30-05` · APPROVED (`2026-12-06`):** Сохранение `src/app/page.tsx` и `src/app/update-budget/page.tsx` без лишних запросов шаблонов (`NO_ACCOUNT` и `auth-boundaries.test.ts` нетронуты), интеграция компактной кнопки-якоря `#monthly-offers` в заголовок `ManagementScreen` без динамического счётчика (через единый проход `management.list` в `obligations/page.tsx` и `management-page.tsx`) и согласованная (при отдельно авторизованной реализации) адаптация только шагов кликов/селекторов в UI- и E2E-тестах (`tests/update-budget.test.tsx`, `tests/hb0191-ui.test.tsx`, `tests/hb028-single-entry.test.tsx`, `tests/budget-draft-lifecycle.test.tsx`, `tests/hb020-ux-presentation.test.ts`, `tests/e2e/support/finance-proof.ts`, `tests/e2e/support/layout-journey.ts`, `tests/auth-e2e/auth.spec.ts`, `tests/layout-e2e/accessibility.spec.ts`, `tests/onboarding-e2e/onboarding.spec.ts`, `tests/finance-e2e/finance.spec.ts`) без ослабления финансовых, auth и негативных проверок.
