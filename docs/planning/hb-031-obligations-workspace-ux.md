# HB-031 — Рабочая область `/obligations`: подробный технический и UX-план (R3)

- **Статус:** Done · **Приёмка владельцем: 2026-12-09** (независимое ревью реализации R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`; авторизованы финализация, публикация, squash merge и деплой в существующую среду Vercel) · **GitHub Issue:** [#41](https://github.com/strakhovdenya/home-budget/issues/41) · **Приоритет:** P1 · **Фаза:** post-MVP usability (`phase-2`)
- **Утверждение плана R3:** независимое финальное ревью **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0** (архив `tmp/hb-031-plan-review-r3-20261208.zip`, SHA-256 `d98ab4863fee898cec08cae1bd135c93f9cc9889a7c276c7ba0f216313d5d1d1`; ветка `feat/issue-41-hb-031-obligations-workspace-ux`, база `cc304f45557fbc51860985b1cddcae0a1ffb603e`).
- **Зависимости:** `HB-018`, `HB-019.2`, `HB-020`, `HB-029`, `HB-030` (все Done / Owner Accepted).
- **Нормативные источники:** [AGENTS.md](../../AGENTS.md), [GEMINI.md](../../GEMINI.md), [CODEX_WORKFLOW.md](../CODEX_WORKFLOW.md), [BUSINESS_RULES.md](../BUSINESS_RULES.md) (`BR-01`..`BR-08`, `BR-10`, `BR-11`), [DECISIONS.md](../DECISIONS.md) (`D36–D45`, `D55–D57`, `D62`), [ARCHITECTURE.md](../ARCHITECTURE.md), [architecture.json](../architecture.json), [OPEN_QUESTIONS.md](../OPEN_QUESTIONS.md) (`Q-HB17-03`), [hb-029-compact-obligations-savings-ux.md](hb-029-compact-obligations-savings-ux.md), [hb-030-guided-month-start-ux.md](hb-030-guided-month-start-ux.md).
- **Сценарии приёмки:** [hb-031-obligations-workspace-ux.md](../../tests/scenarios/phase-01/hb-031-obligations-workspace-ux.md) (`HB31-S01`..`HB31-S07`).

> [!IMPORTANT]
> **OWNER ACCEPTANCE (2026-12-09):** Владелец утвердил реализацию R3 по итогам независимого ревью ZIP (**APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`) и разрешил финализацию документации, обязательные предрелизные браузерные прогоны (`run.ts --auth`, `finance-run.ts --verify`, `recurring-run.ts --verify`), коммит, push, PR с закрытием `#41`, ожидание обязательных проверок GitHub Actions (`CI` + `docs-check`), squash merge и проверку деплоя в существующей среде Vercel. Без изменений `src/domain/**`, `src/infrastructure/**`, `drizzle/**`, `docs/architecture.json`, `scripts/**`, `src/app/page.tsx`, `src/app/savings/page.tsx`, `src/app/history/page.tsx`, `history-screen.tsx`, `app-shell.tsx`, `budget-draft-provider.tsx` и защищённых тестов.

---

## 1. Главная цель и принятые продуктовые решения

Цель `HB-031` — повысить удобство ежедневной работы со страницей `/obligations` на мобильном (`320×640`) и десктопе (`1280×900`), сохраняя простоту персонального checkpoint-first бюджета.

### Согласованные продуктовые решения
1. **Три компактные вкладки на `/obligations` (по умолчанию — «Обязательства»):**
   - **RU:** `Обязательства` · `К добавлению` · `Шаблоны`
   - **EN:** `Obligations` · `To add` · `Templates`
   - **DE:** `Verpflichtungen` · `Zu prüfen` · `Vorlagen`
2. **Вкладка «К добавлению»:** статичное отображение суммы (`tabular-nums`) с редактированием **по требованию** через компактную кнопку с иконкой карандаша.
3. **Вкладка «Обязательства»:** уплотнение мобильных карточек без потери значимых финансовых сведений (строгое различение 4 состояний: обычное с полным резервом, возможное с полным резервом, возможное без резерва, оплаченное/отменённое, а также различных `originPeriod` и `fundingPeriod`).
4. **История изменений в раскрытой строке обязательства:** карточки ревизий (`activeHistory.entries`) и кнопка `Показать ещё` свёрнуты по умолчанию под простой кнопкой **`История изменений`** (без ложного счётчика общего числа записей — см. `M-4`), при сохранении загрузки истории на раскрытии строки, видимости `historyCut`/`detailError`/`hasNewData` и freshness-защиты `actionsDisabled`.
5. **Подтверждение `CONFIG` на вкладке «Шаблоны»:** сохраняется существующий двухшаговый поток `review → confirm` в максимально компактном виде.
6. **Зачистка терминологии:** удаление слов «Предложения / Offers / Angebote» и некорректного «платёж / payment / Zahlung» (вместо обязательства/шаблона обязательства) на `/obligations`, Dashboard, `UpdateBudgetScreen` и в пользовательских подписях `/history` (на `/history` — **исключительно** пользовательские подписи в `messages/*.json`, без изменения `history-screen.tsx`, `recurring.reason`, ключей команд и хранимых данных).
7. **Тесты:** точечные interaction-only адаптации ровно **5** перечисленных существующих тестовых файлов без ослабления финансовых, исторических, авторизационных и негативных assertions.
8. **Вне scope:** `startPeriod` / выбор месяца начала действия шаблона исключены из `HB-031`; отдельная задача `HB-032` не создаётся.

---

## 2. Незыблемые архитектурные и регламентные ограничения

- **Zero changes** в `src/domain/**`, `src/infrastructure/**`, `drizzle/**`, `docs/architecture.json`, финансовых алгоритмах, валидаторах, командах, DTO (`ManagementHistory` не расширяется), форматах хранения и исторических доказательствах.
- **Finance Gate и жизненный цикл `docs/TASKS.md` (`M-2`):**
  - Семантика Finance Gate, сценарии, assertions, инвентарь и `scripts/check-finance-coverage.mjs` **не изменяются**.
  - `docs/TASKS.md` входит в `normativeContexts` (`scripts/check-finance-coverage.mjs:39`, `tests/finance/coverage.json:44271`). Поэтому при авторизованной регистрации/финализации записи `HB-031` в `docs/TASKS.md` выполняется **отдельно разрешённый владельцем точечный refresh единственной записи нормализованного LF SHA-256 для `docs/TASKS.md`** в `tests/finance/coverage.json` (точно по прецеденту `HB-029`/`HB-030`). Вне правки `docs/TASKS.md` файл `coverage.json` не трогается.
- Без новых зависимостей, маршрутов App Router, глобального Context/store или универсальных слоёв.
- Без дублирования финансовых расчётов в presentation-слое и без `localStorage`/`sessionStorage`/`IndexedDB` для вкладок, черновиков или `requestId` (`Q-HB17-03`, `tests/recurring-e2e/recurring.spec.ts:13`).
- Без лишних запросов к серверу/БД (включая `NO_ACCOUNT` и переключение вкладок). Независимые SSR-снимки `management.list` и `loadTemplates` не считаются гарантированно одной ревизии — при расхождении сохраняется fail-closed скрытие `activeDebtNotice`.

---

## 3. Архитектура решения (R3: учтены H1/M1/M2/L1, H-1, M-1..M-5, L-1..L-2 и R2-M1/R2-M2)

### 3.1. Серверная композиция (`src/app/obligations/page.tsx` и `src/app/management-page.tsx`, решение `M-1`)
1. **Строгий разбор query-параметров (`src/features/obligations/presentation.ts`):**
   - Отдельный чистый `parseObligationsQuery(query)` разрешает **только** `period` (через `parsePeriod`) и `tab` (строгий allowlist `'obligations' | 'to-add' | 'templates'`). Посторонние ключи, массивы или невалидные значения возвращают `{ ok: false }` (fail-closed) без загрузки шаблонов.
   - `parseDashboardQuery` (`src/features/dashboard/presentation.ts:28-32`) не изменяется.
2. **Точная композиция с `ManagementPage` без дублирования auth/error/retry:**
   - В `src/app/management-page.tsx` добавляется единственный узкий опциональный проп `embedded?: boolean` (default `false`, поведение `/savings` 100% не меняется): при `embedded === true` `ManagementPage` не рендерит внешний `<h1>`, оставляя `<Alert severity="error">{m('error')}<RetryManagementLoad /></Alert>` (или `<Alert severity="info">`) без дубля заголовка.
   - В `src/app/obligations/page.tsx`:
     - При `!today.ok` или `resolvedAccount.kind !== 'ACCOUNT'` (в т.ч. `NO_ACCOUNT`, `ACCOUNT_SELECTION_REQUIRED`, `STORAGE_ERROR`) — немедленный возврат `<ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} />`: **0 вызовов** `management.list` и **0 вызовов** `loadTemplates`, вкладки и ошибка шаблонов не рендерятся (`tests/auth-boundaries.test.ts` сохраняется 1-в-1).
     - При `!query.ok` — возврат `<ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} />` + `<Alert severity="error">{t('invalidPeriod')}</Alert>` без вызова `loadTemplates`.
     - При `resolvedAccount.kind === 'ACCOUNT'` и валидном `query`:
       - Выполняются ровно **1** вызов `management.list(resolvedAccount.accountId)` и **1** вызов `loadTemplates(requestedPeriod)`, где `requestedPeriod = query.value.period ?? today.value.slice(0, 7)`.
       - Формируется полный ключ области `scopeKey = `${owner.id}:${resolvedAccount.accountId}`` (в соответствии с `src/app/dashboard-account-boundary.ts:20-23`: один принадлежащий владельцу счёт).
       - `ObligationsWorkspace` получает **`key={scopeKey}`**, `initialPeriod={query.value.period}` (явный `?period` для URL) и `requestedPeriod={requestedPeriod}` (точный выбранный месяц для `TemplateScreen`, включая случай ошибки `initial.ok === false`).
       - Если `preloadedList.ok === true`: в `ObligationsWorkspace` передаются `managementInitial={preloadedList.value}` и `managementActions` (для прямого рендера `<ManagementScreen showHeading={false} isActive={displayedTab === 'obligations'} ... />`, что позволяет корректно закрывать локальный `<Dialog>` при деактивации вкладки без Context — см. `M-5`).
       - Если `preloadedList.ok === false`: в `ObligationsWorkspace` передаются `managementInitial={null}` и серверный слот `managementFallback={<ManagementPage kind="OBLIGATION" resolvedAccount={resolvedAccount} preloadedList={preloadedList} embedded />}` (честная ошибка + `RetryManagementLoad` во вкладке 1 без дублирования кода и без падения вкладок 2/3).
       - Если `initial.ok === false`: `TemplateScreen` честно отображает ошибку шаблонов (`authError`/`scopeError`/`storageError`) во вкладках 2/3, не ломая вкладку 1.

### 3.2. Единый владелец состояния `TemplateScreen` (решение `H1` + `M-5` + `R2-M2`)
```text
ObligationsWorkspace (key={scopeKey})
 ├── <h1> Обязательства </h1>
 ├── <Tabs> [ Обязательства | К добавлению | Шаблоны ]  (disabled при isLocked)
 ├── <Box role="tabpanel" hidden={displayedTab !== 'obligations'}>
 │     └── ManagementScreen (key={scopeKey}, showHeading={false}, isActive={displayedTab === 'obligations'})
 │         либо managementFallback (<ManagementPage ... embedded />) при !preloadedList.ok
 └── TemplateScreen (ОДИН экземпляр — всегда смонтирован!)
       ├── единый state: seed, amounts, editingAmountIds, hidden, form (title/amount/enabled/editing/isFormOpen),
       │                 review, frozen, error, saved, busy, unknown, confirmedRevision (bigint | null),
       │                 targetPeriodRef, confirmedRevisionRef, observedListVersion
       ├── производная свежесть: isSeedFresh = seed !== null && seed.originPeriod === currentTargetPeriod
       │                         && (confirmedRevision === null || BigInt(seed.revision) >= confirmedRevision)
       ├── единые подписки: onBudgetCommitted, home-budget:management-revision
       ├── единый lock-сигнал: isLocked = busy || Boolean(review) || unknown || isPeriodNavigating
       ├── activePanel === 'to-add'    -> role="tabpanel" «К добавлению» (PendingObligationsPanel / review / unknown)
       ├── activePanel === 'templates' -> role="tabpanel" «Шаблоны» (TemplatesCatalogPanel / review / unknown)
       └── activePanel === 'hidden'    -> <Box hidden> (display: none; подписки и состояние живы)
```

**Ключевые гарантии (с учётом `M-5` и `R2-M2`):**
- При создании/редактировании/отключении шаблона на вкладке «Шаблоны» единый `TemplateScreen` после успешного `commit` обновляет `seed` через `actions.load` → при успешном свежем чтении изменения сразу видны в «К добавлению» без доп. запросов на клике вкладки.
- **Пост-коммит свежесть через `CommitReceipt.aggregateRevision` (единое решение `R2-M2` без отдельного флага `staleAfterCommit`):**
  - В `src/domain/updates/contracts.ts:19` и `src/domain/recurring/ports.ts:8-9` оба успешных исхода (`actions.commit` при `r.ok` и `actions.status` при `r.ok && r.value`) уже возвращают `CommitReceipt` с `aggregateRevision: string` (общеаккаунтная монотонно растущая ревизия).
  - В `committed(receipt: CommitReceipt)` немедленно обновляется монотонный порог `confirmedRevision = max(confirmedRevision, BigInt(receipt.aggregateRevision))` (синхронно в state и `confirmedRevisionRef`, с проверкой формата `/^\d+$/`; сбрасывается только при пересоздании компонента по `key={scopeKey}`).
  - Вводится единый чистый предикат приемлемости снимка:
    `isAcceptableSnapshot(next, expectedPeriod, floor) = next.originPeriod === expectedPeriod && (floor === null || BigInt(next.revision) >= floor)`.
  - Производная свежесть `isSeedFresh` вычисляется в рендере без лишних effects:
    `isSeedFresh = seed !== null && isAcceptableSnapshot(seed, currentTargetPeriod, confirmedRevision)`.
  - Это правило применяется **одинаково** ко всем трём источникам снимка: (1) post-commit `actions.load`, (2) `router.refresh()` и входящим серверным props `initial` (включая Back/Forward), (3) ручному `reload()` («Обновить»).
  - Смена `originPeriod` сама по себе **не снимает защиту**: устаревший снимок другого периода с `BigInt(next.revision) < confirmedRevision` отклоняется и не заменяет `seed`.
  - Если после успешного `commit`/`status` последующее чтение (`actions.load`) завершилось ошибкой или вернуло снимок с `revision < confirmedRevision` / неверным периодом:
    - сохраняется достоверный зелёный баннер `saved` (уже успешный `commit` **никогда** не повторяется автоматически!);
    - показывается честная ошибка обновления (`storageError`/`stale`);
    - `isSeedFresh` остаётся `false`, что блокирует подготовку любых новых команд (`prepare()` и кнопки действий отключены), оставляя доступной кнопку `Обновить` (`reload()`). Защита снимается автоматически только при получении снимка для `currentTargetPeriod` с `BigInt(next.revision) >= confirmedRevision`.
- При `ACCEPT` в «К добавлению» вызываются существующие `notifyBudgetCommitted()`, `router.refresh()` и `actions.load` → всегда смонтированный `ManagementScreen` обновляет список и `safeDaily` через `onBudgetCommitted` (если чтение `ManagementScreen` не завершилось ошибкой).
- При ручном `Обновить` в `ManagementScreen` диспатчится `home-budget:management-revision` → смонтированный `TemplateScreen` fail-closed скрывает устаревший `activeDebtNotice`.
- При автономном рендере `<TemplateScreen />` без `activePanel` (изолированные unit-тесты) рендерятся оба блока, не ломая существующую изоляцию.

### 3.3. Штатная URL-навигация, асинхронная согласованность периода и `UNKNOWN` unlock (решение `H-1`, `M1`, `R2-M1`, `R2-M2`)
Никакого самодельного роутера и никаких циклов переписывания `window.history` внутри `popstate`:

1. **Единственный источник периода (`initialPeriod` / `targetPeriod` / `targetPeriodRef`):**
   - `ObligationsWorkspace` **не заводит** дублирующий клиентский state `activePeriod`. Явный `?period=` для URL берётся строго из серверного пропа `initialPeriod: Period | null`, обновляемого Next.js App Router при `router.push` и Back/Forward между разными `?period=`.
   - `TemplateScreen` получает опциональный `targetPeriod?: string` (от `ObligationsWorkspace` — `requestedPeriod`; при автономном рендере в unit-тестах вычисляется `initial.ok ? initial.value.originPeriod : today.slice(0, 7)`), синхронно отражаемый в `targetPeriodRef.current = currentTargetPeriod` на каждом рендере.
   - При клике по вкладке (когда `!isLocked`): `setActiveTab(nextTab)` и штатный shallow `window.history.pushState(null, '', obligationsHref(nextTab, initialPeriod))` — **0 серверных/БД-запросов**, сохранение `initialPeriod` (если он был в URL).
2. **Legacy `#monthly-offers`:**
   - Ссылки из `dashboard-screen.tsx:40` и `update-budget-screen.tsx:848` ведут на `/obligations?tab=to-add`.
   - Однократный fallback на маунте: если `initialTab === 'obligations'`, в `window.location.search` нет `tab` и `window.location.hash === '#monthly-offers'`, выполняется `setActiveTab('to-add')` + `window.history.replaceState(null, '', obligationsHref('to-add', initialPeriod))`.
   - Ссылка `/obligations?period=YYYY-MM` в `src/features/shell/app-shell.tsx:20` остаётся неизменной (`tests/shell.test.tsx`).
3. **Смена месяца, защита во время pending-перехода и несовпадения периода:**
   - `PendingMonthBar` запускает `startPeriodTransition(() => router.push(obligationsHref('to-add', nextPeriod)))` (при автономном рендере `TemplateScreen` без workspace — `periodHref('/obligations', nextPeriod)`).
   - Пока `isPeriodNavigating === true` или `!isSeedFresh` (в т.ч. `seed.originPeriod !== currentTargetPeriod`):
     - подготовка любых новых команд (`prepare()` и кнопки `Добавить`, `Пропустить месяц`, `✎`, `Изменить`, `Отключить`/`Включить`, `Проверить`) **полностью заблокирована**;
     - при `isPeriodNavigating === true` дополнительно отключены `<Tabs>` и `PendingMonthBar`, а заголовок полосы месяца продолжает показывать **фактически загруженный `seed.originPeriod`** + компактный статус `Загрузка выбранного месяца…`.
   - Кнопка `Обновить` (`reload()`) остаётся доступной при `!disabled && !review && !isPeriodNavigating`, запрашивая `const requested = targetPeriodRef.current` и после `await` отбрасывая ответ, если `targetPeriodRef.current !== requested` или `!isAcceptableSnapshot(next, requested, confirmedRevisionRef.current)`.
4. **Browser Back/Forward (`popstate`) во время незавершённого `commit`/`status`/`UNKNOWN` и детерминированный unlock:**
   - Слушатель `popstate` парсит `window.location.search` через `parseObligationsQuery` и при валидном `tab` обновляет `activeTab` (не вызывая `history.pushState`/`go`).
   - При `isLocked === true` (`busy || Boolean(review) || unknown || isPeriodNavigating`):
     - неактивные `<Tab>` имеют `disabled={isLocked}`;
     - `displayedTab = isLocked ? lockedTab : activeTab` (панель `review`/`UNKNOWN` остаётся видимой без борьбы с `window.history`);
     - `useEffect` для входящих props `initial` не модифицирует `seed` и `frozen.current` (`requestId`, `originPeriod`, `fundingPeriod`, `amountCents`) пока `busy || unknown || review` (`HB20-UX03`).
   - **Разрешение после `await` в `committed(receipt)` и при снятии лока:**
     - Ни один `async`-обработчик (`confirm`, `status`, `committed`, `reload`) **не опирается** на `origin`/`targetPeriod`, захваченные замыканием до `await`: после `await` читается актуальный `const liveTarget = targetPeriodRef.current` и актуальный `confirmedRevisionRef.current`.
     - В `committed(receipt)`: после записи `confirmedRevision`, сохранения `saved`, очистки `unknown`/`review`/`frozen`, `notifyBudgetCommitted()` и `router.refresh()`, выполняется один штатный `await actions.load(liveTarget)` (для живого периода `liveTarget`, без лишних запросов). После `await` ответ применяется **только если** `targetPeriodRef.current === liveTarget` **и** `isAcceptableSnapshot(nextSeed, liveTarget, confirmedRevisionRef.current)` (иначе устаревший/несовпадающий ответ отбрасывается, а `isSeedFresh` остаётся `false` до прихода свежего `initial` или успешного `reload()`).
     - В `useEffect` для `initial` (после снятия `busy`/`unknown`/`review`): входящий `next` принимается **только если** `isAcceptableSnapshot(next, currentTargetPeriod, confirmedRevision)` — при смене периода сбрасывает `amounts`/`editingAmountIds`/`hidden`, при том же периоде обновляет `seed` при `BigInt(next.revision) > BigInt(seed.revision)`.
     - При переходе `isLocked: true → false` `ObligationsWorkspace` сверяет `activeTab` с `window.location.search`, гарантируя согласованность **URL ↔ вкладка ↔ `seed`**.
   - При реальном уходе на другой маршрут или полной перезагрузке (`F5`) действует существующий memory-only контракт `Q-HB17-03` (без ложных обещаний восстановления после `F5`).

---

## 4. Детальный дизайн каждой вкладки

### 4.1. Вкладка 1 — «Обязательства» (`ManagementScreen`)
1. **Заголовок и верхние действия (`L-2`):**
   - Единый `<h1>Обязательства</h1>` в `ObligationsWorkspace`; в `ManagementScreen` проп `showHeading?: boolean` (default `true`, на `/obligations` передаётся `false`, на `/savings` остаётся `true`).
   - Устаревшая кнопка `monthlyOffersAnchor` (`Предложения ↓`, `management-screen.tsx:1051-1055`) **удаляется напрямую** без лишнего пропа `showOffersAnchor` (на `/savings` она никогда не рендерилась, на `/obligations` заменена вкладкой «К добавлению»). Вверху остаются `Создать` (`contained`) и `Обновить` (`outlined`) в одну строку.
2. **Точная 4-вариантная финансовая семантика мобильных карточек (`M2`):**
   - Строго различаются:
     1. `UNPAID && !isPossible && reserveFull` → `Полный резерв` (`fullReserveShort`).
     2. `UNPAID && isPossible && reserveFull` → `Возможное · Весь остаток зарезервирован` (`u('possible')` + `t('selectedReserve')`).
     3. `UNPAID && isPossible && !reserveFull` → `Возможное · Не зарезервировано` (`u('possible')` + `t('noReserve')`).
     4. `PAID` / `CANCELLED` → явный статус (`Оплачено` / `Отменено`) + `Не зарезервировано` (`t('noReserve')`), резерв `0,00 €` (`itemReservedCents(item)`).
   - Различие `originPeriod !== fundingPeriod` всегда отображается явно (`Исх. ... · Фин. ...`); при совпадении — один месяц.
   - При активном фильтре `status === 'UNPAID'` повторяющееся слово «Не оплачено» опускается на карточке; при «Все статусы» (`status === ''`) или терминальных статусах статус выводится явно первым элементом.
3. **Поиск, фильтры и раскрытая строка (`M-4`, `M-5`):**
   - Кнопка `×` очистки в `renderSearchField` (видна при `search.length > 0`).
   - На мобильном (`!isDesktop`) при `isNonDefaultFilter && !filtersOpen` — компактная кнопка `Сбросить фильтры` рядом со строкой итогов.
   - Desktop-таблица: клик по ячейке названия строки также раскрывает/сворачивает её (при сохранении `IconButton` с `aria-expanded` в крайней правой колонке).
   - Внутри раскрытой панели:
     - инлайн-индикатор `Загрузка…` (`role="status"`) пока `detailPending === true`;
     - приоритетный порядок действий для `kind === 'OBLIGATION'`: `Оплачено` (`contained`) → `Частичная оплата` (`outlined`) → `Изменить` (`outlined`) → `Отменить` (`text`, `color="error"`); на `/savings` порядок действий без изменений;
     - `detailError`, предупреждение `hasNewData` и 1-строчный срез `historyCut` остаются видимы сразу (freshness и ошибки никогда не прячутся);
     - карточки ревизий (`activeHistory.entries`) и кнопка `Показать ещё` свёрнуты по умолчанию в `<Collapse>` под простой кнопкой **`История изменений`** (`aria-expanded`, **без** счётчика `total`, которого нет в DTO `ManagementHistory` — `M-4`).
   - **Локальный `<Dialog>` при деактивации вкладки (`M-5`):** `ManagementScreen` принимает опциональный `isActive?: boolean` (default `true`). При `!isActive` локальный диалог `entry` закрывается (`setEntry(null)` и `open={Boolean(entry) && isActive}`), **не затрагивая** `BudgetDraftProvider`, сохранённый черновик и `UNKNOWN` recovery!

### 4.2. Вкладка 2 — «К добавлению» (`TemplateScreen`, `activePanel === 'to-add'`)
1. **Компактная полоса месяца (`PendingMonthBar`, `L-1`):**
   - Адаптивный перенос (`flexWrap: 'wrap'`) на `288px` вместо сжатия кнопок:
     - мобильный (`xs`): строка 1 — `[ ← ]` **`Декабрь 2026`** `[ → ]`; строка 2 — `[ Выбрать месяц ▾ ]` `[ Обновить ]` (+ `[ Текущий ]`, если выбран не текущий берлинский месяц);
     - десктоп (`sm+`): компактная 1 строка.
   - Форма произвольного выбора (`Месяц`, `Год`, `Показать`) скрыта в `<Collapse>` по умолчанию. Все интерактивные элементы `>= 44 px`, отключены при `isLocked`.
2. **Статичная сумма + редактирование по требованию (`✎`, `M-5`):**
   - Сумма по умолчанию отображается статично (`tabular-nums`, `fontWeight: 700`) с кнопкой карандаша (`aria-label="Изменить сумму"`, `minWidth: 44, minHeight: 44`).
   - По клику раскрывается `<TextField size="small" inputMode="decimal" autoComplete="off" />` с автофокусом.
   - `editingAmountIds` и `amounts` сбрасываются при смене `originPeriod` и после успешного `committed()` (`M-5`).
3. **Иерархия действий и адаптивный перенос (`L-1`):**
   - `Добавить` (`contained`) · `Пропустить месяц` (`outlined`) · `Позже` (`text`, `color="inherit"`), обёрнуты в `Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}` (на `288px`, особенно в DE `Hinzufügen / Monat auslassen / Später`, спокойно переносятся на 2-ю строку с `minHeight: 44`).
   - Одна лаконичная поясняющая строка на вкладку: `Кнопка «Добавить» открывает проверку; обязательство и резерв создаются только после подтверждения. Если счёт уже оплачен и учтён в карте — «Пропустить месяц». «Позже» ничего не сохраняет.`
4. **Компактный `activeDebtNotice`:**
   - Fail-closed guard (`scopeKey`, `activeObligations.revision === seed.revision`, `home-budget:management-revision`) сохраняется 1-в-1.
   - Компактный callout в 2 чётких тезиса: (1) уже существующий неоплаченный счёт (`origin`, `amount`, `funding`); (2) добавление создаст отдельное новое обязательство за `month`.
5. **«Позже», пустые состояния и решения за месяц:**
   - При `hidden.length > 0`: полоса `Скрыто на потом: {n}` + кнопка **`Показать снова`** (сброс локального `hidden`, **0** запросов к БД).
   - Нет активных шаблонов → `Нет активных шаблонов.` + кнопка `Открыть «Шаблоны»`.
   - Активные шаблоны есть и `offers.length === 0` → `За {month} нет шаблонов к добавлению.`
   - Блок `Решения за {month} ({n})` с историческими названиями `d.title` (`HB20-UX05`): свёрнут по умолчанию при `visibleOffers.length > 0`, раскрыт по умолчанию при `visibleOffers.length === 0 && decisions.length > 0`.
6. **Фокус (`M-5`):**
   - При отмене или завершении `review` для `ACCEPT`/`DECLINE` фокус возвращается на контейнер/область вкладки «К добавлению» (`tabIndex={-1}`), никогда не пытаясь сфокусировать скрытый `titleInput` вкладки «Шаблоны».

### 4.3. Вкладка 3 — «Шаблоны» (`TemplateScreen`, `activePanel === 'templates'`)
1. **Закрытая по умолчанию `<Collapse>`-форма (`+ Новый шаблон` / `Изменить` / `Отмена`):**
   - Поля: `Название`, `Сумма`, чекбокс `Включён`, 1 строка пояснения (`Настройки шаблона влияют на месяцы без принятого решения. Уже созданные обязательства и сохранённые решения по месяцам не меняются.`), `Проверить` (`contained`) и `Отмена` (`text`).
2. **Детерминированный список:**
   - Сортировка при рендере: `enabled === true` сверху, `enabled === false` (приглушённо) ниже, внутри — `title.localeCompare(locale, { sensitivity: 'base' })`. Суммы в `tabular-nums`, действия `Изменить` (`outlined`) и `Отключить`/`Включить` (`text`, `minHeight: 44`).
3. **Компактный `review → confirm` и фокус (`M-5`):**
   - 2-шаговый `review → confirm` для `CONFIG` сохраняется (`E-04`, `E-11`, `HB20-UX05`).
   - При отмене `review` для `CONFIG`: фокус возвращается на `titleInput` **только если `isFormOpen === true`**; если `review` был вызван кнопкой `Отключить`/`Включить` на строке (`isFormOpen === false`), фокус возвращается на контейнер вкладки «Шаблоны» (`tabIndex={-1}`), не падая в `document.body`.
   - При устаревании версии открытой на редактирование формы в фоне (если `seed.configs` обновился) серверный отказ `STALE_TEMPLATE` честно сохраняет черновик и просит обновить данные (существующий механизм `template-screen.tsx:79-80`).
4. **Ссылка `/history`:** отделена `<Divider>` внизу секции.

---

## 5. Согласованные Wireframes (Mobile `320×640` и Desktop `1280×800`, решение `M-3` и `L-1`)

> **Синтетическая фикстура для §5.1 (строго по `D36`):** `today = 2026-12-08` (`31 - 8 + 1 = 24` дня), `B = 1 500,00 €` (`150000`), `A = { 2026-12: 1 500,00 € }`, `S = 0`, 3 активных `UNPAID`-обязательства: `Аренда` (`800,00 €`, полный резерв `800,00 €`), `Интернет` (`45,00 €`, полный резерв `45,00 €`), `Ремонт` (`100,00 €`, возможное без резерва `0,00 €`). Итого: `Показано: 3`, `Остаток: 945,00 €`, `Зарезервировано: 845,00 €`, `Возможные (без резерва): 100,00 €`, `F = 655,00 €` (`65500`), `safeDailyLimit = floor(65500 / 24) = 2729` (**`27,29 €`**).

### 5.1. Вкладка 1 — «Обязательства»
```text
── Mobile (320×640, рабочая ширина 288px) ──────────────────────
Обязательства
[ Обязательства ] [ К добавлению ] [ Шаблоны ]
────────────────────────────────────────────────────────────────
[ Создать ]  [ Обновить ]
┌──────────────────────────────────────────────────────────────┐
│ Карта: 1 500,00 € · Проверено: 08.12.2026                    │
│ Безопасный дневной лимит: 27,29 €                            │
└──────────────────────────────────────────────────────────────┘
[ Поиск по названию…                                       × ]
[ Фильтры и сортировка: Не оплачено · По названию           ▾ ]
Показано: 3 · Остаток: 945,00 € · Резерв: 845,00 €
Возможные (без резерва): 100,00 €  [Сбросить*]
┌──────────────────────────────────────────────────────────────┐
│ Аренда                                          800,00 €  ▾  │
│ Декабрь 2026 · Полный резерв                                 │
├──────────────────────────────────────────────────────────────┤ ← раскрыта
│ [ Оплачено ] [ Частичная оплата ]                            │
│ [ Изменить ]   Отменить                                      │
│ (при загрузке: Загрузка…)                                    │
│ Первонач.: 800 € · Остаток: 800 € · Резерв: 800 €            │
│ Свободно в месяце финансирования: 655,00 €                   │
│ История по 08.12.2026, срез знаний 12                        │
│ ▸ История изменений                                          │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Интернет                                         45,00 €  ▾  │
│ Исх. нояб. 2026 · Фин. дек. 2026 · Полный резерв · 15.12     │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Ремонт                                          100,00 €  ▾  │
│ Декабрь 2026 · Возможное · Не зарезервировано                │
└──────────────────────────────────────────────────────────────┘
(*«Сбросить» видно только при активном нестандартном фильтре)

── Desktop (1280×800, рабочая ширина ~940px) ───────────────────
Обязательства                                    [ Создать ] [ Обновить ]
[ Обязательства ]  [ К добавлению ]  [ Шаблоны ]
─────────────────────────────────────────────────────────────────────────
┌ Карта: 1 500,00 €   Проверено: 08.12.2026   Безопасный лимит: 27,29 € ┐
[ Поиск… × ] [ Статус ▾ ] [ Исх. мес. ▾ ] [ Фин. мес. ▾ ] [ Сорт. ▾ ]
Показано: 3 · Осталось оплатить: 945,00 € · Зарезервировано: 845,00 € · Возможные (без резерва): 100,00 €
┌───────────────────────────────────────────────────────────────────────┐
│ Название   │ Статус │ Исх.   │ Фин.   │ Срок  │ Остаток │ Резерв  │   │
│ Аренда     │ Не опл │ Дек 26 │ Дек 26 │ —     │ 800,00€ │ 800,00€ │ ▾ │
│ Интернет   │ Не опл │ Ноя 26 │ Дек 26 │ 15.12 │  45,00€ │  45,00€ │ ▾ │
│ Ремонт*    │ Не опл │ Дек 26 │ Дек 26 │ —     │ 100,00€ │   0,00€ │ ▾ │
└───────────────────────────────────────────────────────────────────────┘
```

### 5.2. Вкладка 2 — «К добавлению» (с явным переносом на `288px`, `L-1`)
```text
── Mobile (320×640, рабочая ширина 288px) ──────────────────────
Обязательства
[ Обязательства ] [ К добавлению ] [ Шаблоны ]
────────────────────────────────────────────────────────────────
┌──────────────────────────────────────────────────────────────┐
│ [ ← ]        Декабрь 2026        [ → ]                       │
│ [ Выбрать месяц ▾ ]  [ Обновить ]  [ Текущий* ]              │
│ (Collapse по клику: [ Месяц ▾ ] [ Год ] [ Показать ])        │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Интернет                                      45,00 €  [ ✎ ] │
│ (по клику на ✎: [ Сумма: 45,00              ])               │
│ ℹ Неоплачен «Интернет» за нояб. 2026 · 45,00 € (фин. дек.)   │
│   Добавление создаст отдельное обязательство за дек. 2026.   │
│ [ Добавить ]  [ Пропустить месяц ]                           │
│ Позже                                                        │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Садик                                         50,00 €  [ ✎ ] │
│ [ Добавить ]  [ Пропустить месяц ]                           │
│ Позже                                                        │
└──────────────────────────────────────────────────────────────┘
(если есть скрытые: Скрыто на потом: 1 · [ Показать снова ])
▸ Решения за декабрь 2026 (1)
Кнопка «Добавить» открывает проверку; резерв создаётся только
после подтверждения. «Позже» ничего не сохраняет.

── Desktop (1280×800, рабочая ширина ~940px) ───────────────────
[ ← ]  Декабрь 2026  [ → ]   [ Текущий* ]   [ Выбрать месяц ▾ ]   [ Обновить ]
┌─────────────────────────────────────────────────────────────────────────┐
│ Интернет         45,00 € [ ✎ ]   [ Добавить ] [ Пропустить месяц ] Позже│
│ ℹ Есть неоплаченный счёт «Интернет» за нояб. 2026 · 45,00 € (фин. дек.) │
│   Добавление создаст отдельное новое обязательство за дек. 2026.        │
├─────────────────────────────────────────────────────────────────────────┤
│ Садик            50,00 € [ ✎ ]   [ Добавить ] [ Пропустить месяц ] Позже│
└─────────────────────────────────────────────────────────────────────────┘
▸ Решения за декабрь 2026 (1)
```

### 5.3. Вкладка 3 — «Шаблоны»
```text
── Mobile (320×640, рабочая ширина 288px) ──────────────────────
Обязательства
[ Обязательства ] [ К добавлению ] [ Шаблоны ]
────────────────────────────────────────────────────────────────
[ + Новый шаблон ]
┌─ (Collapse — закрыт по умолчанию) ───────────────────────────┐
│ Новый шаблон / Изменить шаблон                               │
│ [ Название                                                 ] │
│ [ Сумма                                                    ] │
│ [✓] Включён                                                  │
│ Влияет на месяцы без решения; созданные счета не меняются.   │
│ [ Проверить ]  Отмена                                        │
└──────────────────────────────────────────────────────────────┘
┌──────────────────────────────────────────────────────────────┐
│ Аренда                                             800,00 €  │
│ Включён                        [ Изменить ]      Отключить   │
├──────────────────────────────────────────────────────────────┤
│ Интернет                                            45,00 €  │
│ Включён                        [ Изменить ]      Отключить   │
├──────────────────────────────────────────────────────────────┤
│ Спортзал (приглушённый текст)                       35,00 €  │
│ Отключён                       [ Изменить ]       Включить   │
└──────────────────────────────────────────────────────────────┘
────────────────────────────────────────────────────────────────
Сохранённая финансовая история

── Desktop (1280×800, рабочая ширина ~940px) ───────────────────
                                                  [ + Новый шаблон ]
(Collapse формы сверху при открытии: Название | Сумма | [✓] Включён | [Проверить] Отмена)
┌──────────────────────────────────────────────────────────────────┐
│ Название        │ Сумма     │ Статус    │ Действия               │
│ Аренда          │ 800,00 €  │ Включён   │ [Изменить]  Отключить  │
│ Интернет        │  45,00 €  │ Включён   │ [Изменить]  Отключить  │
│ Спортзал        │  35,00 €  │ Отключён  │ [Изменить]   Включить  │
└──────────────────────────────────────────────────────────────────┘
────────────────────────────────────────────────────────────────────
Сохранённая финансовая история
```

---

## 6. Сравнение пользовательских сценариев «До и После»

| Пользовательский сценарий | До (`cc304f45`) | После (`HB-031`) |
|---|---|---|
| **Открыть обязательства на телефоне и оплатить счёт** | 3-строчные карточки с повтором «Не оплачено» + «Полный резерв»; при раскрытии статус загрузки за пределами экрана, `Оплачено` на 3-м месте, под кнопками сразу 600–900 px истории, ниже длинный блок шаблонов. | Чистая вкладка «Обязательства»; 2-строчная карточка с полной 4-вариантной финансовой точностью; инлайн-загрузка; `Оплачено` первым (`contained`); история ревизий в дополнительном раскрытии `История изменений`. |
| **Разобрать регулярные счета за месяц** | Прокрутка мимо обязательств → ~350 px навигации «Показать месяц» → 3 одинаковых plain-text кнопки на каждой карточке, всегда открытый `TextField` и повтор `declineHint` в каждой карточке. | 1 тап по «К добавлению» (или ссылка с Дашборда `/obligations?tab=to-add`) → компактная адаптивная полоса месяца → статичные суммы + `✎` по требованию → чёткие `Добавить` / `Пропустить месяц` / `Позже` → быстрая поочерёдная проверка. |
| **Скрыть счёт на «Позже», затем вернуть** | При скрытии всех позиций — пустой экран; требуется лишний запрос к БД. | Явная строка `Скрыто на потом: N` + кнопка `Показать снова` (**0** запросов к БД). |
| **Посмотреть и отредактировать шаблоны** | Прокрутка мимо обязательств, навигации месяца, карточек и всегда открытой формы → несортированный список без границ и без кнопки отмены редактирования. | 1 тап по «Шаблоны» → отсортированный список (активные сверху, по алфавиту), форма закрыта до нажатия `+ Новый шаблон`/`Изменить`, явная `Отмена`, компактный `review → confirm`. |
| **Перейти с Дашборда / после старта месяца** | «Ежемесячные предложения» → `#monthly-offers` внизу длинной страницы с путающим «Платежи за ...». | «К добавлению» → `/obligations?tab=to-add` с чистой терминологией. |

---

## 7. Точный перечень затрагиваемых файлов с обоснованием

### Новые файлы (строго в слое `features` + новый тест)
1. `src/features/obligations/presentation.ts` — строгий `parseObligationsQuery` (`period` + `tab` allowlist) и `obligationsHref(tab, period)`.
2. `src/features/obligations/obligations-workspace.tsx` — единый `<h1>`, `<Tabs>`, keep-mounted `ManagementScreen` (либо `managementFallback`) и один `TemplateScreen`, `key={scopeKey}`, shallow `pushState`/`popstate`, `displayedTab = isLocked ? lockedTab : activeTab`, `isPeriodNavigating`, fallback `#monthly-offers`.
3. `src/features/recurring/pending-month-bar.tsx` — компактная адаптивная полоса выбора месяца со свёрнутым `<Collapse>` произвольного выбора и `useTransition` (`isPeriodNavigating`).
4. `src/features/recurring/template-views.tsx` — чистые презентационные представления (`PendingObligationsPanel`, `TemplatesCatalogPanel`) без собственного финансового состояния (`H1`).
5. `tests/hb031-obligations-tabs-ui.test.tsx` — unit/UI-сьют для `HB31-S01`..`HB31-S06`.

### Изменяемые файлы (строго в слоях `app`, `features`, `shared/i18n`)
1. `src/app/obligations/page.tsx` — `parseObligationsQuery`, ранний выход без `loadTemplates` при `!today.ok`/`resolvedAccount.kind !== 'ACCOUNT'`, передача `key={scopeKey}`, `initialPeriod`, `requestedPeriod`, `initialTab`, `managementInitial` / `managementFallback`.
2. `src/app/management-page.tsx` (`M-1`) — добавление узкого пропа `embedded?: boolean` (default `false`), чтобы при ошибке `preloadedList` внутри `ObligationsWorkspace` не дублировался `<h1>`, сохраняя `<Alert>` + `<RetryManagementLoad />` и полную неизменность `/savings`.
3. `src/features/management/management-screen.tsx` — опциональные пропы `showHeading?: boolean` (default `true`) и `isActive?: boolean` (default `true`, закрытие локального `<Dialog>` при `!isActive` без влияния на `BudgetDraftProvider`), прямое удаление кнопки `monthlyOffersAnchor` (`L-2`), очистка поиска `×`, мобильный `Сбросить фильтры`, 4-вариантная компактная мобильная карточка (`M2`), кликабельное название строки на desktop, инлайн-статус загрузки, порядок действий `PAID` first + `CANCELLED` как `text`/`error`, свёрнутые карточки ревизий под простой кнопкой `История изменений` (`M-4`) при сохранении видимости `historyCut`/`detailError`/`hasNewData` и `actionsDisabled`.
4. `src/features/recurring/template-screen.tsx` — единый владелец состояния (`H1`), пропы `activePanel`, `targetPeriod`, `onSelectTab`, `onLockChange`, `isPeriodNavigating`, `editingAmountIds` (сброс на смене месяца и `committed()`), `isFormOpen`, монотонный `confirmedRevision` из `CommitReceipt.aggregateRevision` (`bigint`) + `targetPeriodRef` + единый предикат `isAcceptableSnapshot` и производный `isSeedFresh` (`R2-M1`, `R2-M2`, `M-5`), корректный фокус (с учётом `isFormOpen`), компактный `review`.
5. `src/features/dashboard/dashboard-screen.tsx` — `href="/obligations?tab=to-add"` (строка 40).
6. `src/features/budget-updates/update-budget-screen.tsx` — `href="/obligations?tab=to-add"` (строка 848).
7. `src/shared/i18n/messages/ru.json`, `en.json`, `de.json` — симметричные ключи вкладок/контролов и зачистка терминологии (`/obligations`, Dashboard, `UpdateBudgetScreen`, пользовательские заголовки `/history`).

### Файлы, гарантированно НЕ затрагиваемые реализацией кода
- `src/domain/**`, `src/infrastructure/**`, `drizzle/**`, `docs/architecture.json`, `scripts/check-finance-coverage.mjs`
- `src/app/page.tsx`, `src/app/update-budget/page.tsx`, `src/app/savings/page.tsx`, `src/app/history/page.tsx`
- `src/features/financial-history/history-screen.tsx`
- `src/features/shell/app-shell.tsx`
- `src/features/dashboard/period-navigation.tsx`, `src/features/dashboard/presentation.ts`
- `src/features/budget-updates/budget-draft-provider.tsx`
- *(Примечание `M-2`: `tests/finance/coverage.json` не меняется при реализации кода; точечный refresh единственной записи LF SHA-256 для `docs/TASKS.md` выполняется только с отдельного разрешения владельца при фактической правке `docs/TASKS.md`.)*

---

## 8. Точный перечень 5 существующих тестовых файлов для interaction-only адаптации (`M-4`)

### Защищённые тесты без единого изменения (обязаны пройти как есть)
`tests/auth-boundaries.test.ts`, `tests/shell.test.tsx`, `tests/dashboard-presentation.test.ts`, `tests/hb020-ux-presentation.test.ts`, `tests/management-ui.test.tsx`, `tests/financial-history-ui.test.tsx`, `tests/financial-history-boundary.test.ts`, `tests/obligations.test.ts`, `tests/recurring.test.ts`, `tests/recurring-boundary.test.ts`, `tests/management.test.ts`, `tests/hb029-management.test.ts`, `tests/architecture.test.ts`, `tests/finance-coverage.test.ts`, все `tests/integration/*.test.ts`.

### Ровно 5 существующих файлов с interaction-only адаптациями (без ослабления assertions)

| # | Файл теста | Точные места адаптации | Что НЕ ослабляется |
|---|---|---|---|
| 1 | `tests/e2e/support/recurring-proof.ts` | `open`, `section`, `review`: открытие вкладки `To add` (`?tab=to-add` или клик вкладки); при `amount` — 1 клик по `✎` перед `.fill(amount)`. | Все проверки write-set (`allowed`), replay, `state()` oracle. |
| 2 | `tests/recurring-e2e/recurring.spec.ts` | `E-04`, `E-11`: клик на вкладку `Templates` перед `Disable`/`Enable`; `E-12`: проверка `disabled` на компактной полосе месяца (и при раскрытии — на `combobox`/`spinbutton`). | `E-01`..`E-12` включая `E-07`/`E-08` PG-блокировки, `E-09`/`E-10` `UNKNOWN`, `E-12` forged scope/session, пустые `localStorage`/`sessionStorage`. |
| 3 | `tests/hb020-ui.test.tsx` | `HB20-T01` (L113–117): клик `✎` перед вводом `'50'` + обновлённый `periodContext`; `HB20-T02` (L132): обновлённый `periodContext`; `HB20-UX03` (L172–179): клик `Choose month` перед `selectOptions(..., '12')`, клик `✎` перед проверкой textbox `'60.00'` + обновлённый `periodContext`. | Заморозка `originPeriod === fundingPeriod === P` и `frozen` через `UNKNOWN`, запрет `input[type="month"]`, `HB20-UX02` живой `safeDaily`, `HB20-UX05` исторический `d.title`. |
| 4 | `tests/hb029-management-ui.test.tsx` | Строка `811`: 1 клик по кнопке `История изменений` **до** `await screen.findByRole('button', { name: catalogs.en.management.more })`. *(Остальные ~10 проверок `History through` и `newData` проходят без изменений.)* | `actionsDisabled`, `hasNewData`, `detailError`, `suggestRelease`, `M5`, `R2-M1`, `onBudgetCommitted`. |
| 5 | `tests/hb030-month-start-ui.test.tsx` | `HB30-S05` (L898–905): проверка вкладки «К добавлению» вместо удалённого `#monthly-offers`, 1 `declineHint` на вкладку; `L1028` и `L1601`: `href="/obligations?tab=to-add"` на Дашборде; `L1210–1235`: проверка `ObligationsWorkspace` + 0 вызовов `loadTemplates` на `NO_ACCOUNT`. | Fail-closed `activeDebtNotice` (`scopeKey`, `revision`, `home-budget:management-revision`), 1 вызов `management.list` на `ACCOUNT` / 0 на `NO_ACCOUNT`, все `HB30-S01`..`S04`/`S06`/`H1`/`H2`/`R3`. |

---

## 9. Критерии приёмки (5) и полный обязательный CI-контур (`M-2`)

1. **AC-1 (Структура 3 вкладок, URL и серверная композиция):** `/obligations` открывается на «Обязательства»; `?tab=to-add`, `#monthly-offers` и ссылки с Dashboard/`UpdateBudgetScreen` открывают «К добавлению»; `?tab=templates` открывает «Шаблоны»; клики по вкладкам делают **0** БД-запросов; `initialPeriod` сохраняется в URL; `isPeriodNavigating` блокирует действия во время перехода месяца; невалидные query отклоняются fail-closed; на `NO_ACCOUNT` `management.list` и `loadTemplates` не вызываются; на ошибке `preloadedList` сохраняется `RetryManagementLoad` через `ManagementPage embedded`; `ObligationsWorkspace` сбрасывается по `key={scopeKey}`.
2. **AC-2 (Единое состояние и финансовые гарантии):** один смонтированный `TemplateScreen` + keep-mounted `ManagementScreen`; `CONFIG` и `ACCEPT` синхронизируют вкладки через существующие механизмы; монотонный порог `confirmedRevision` из `CommitReceipt.aggregateRevision` (`bigint`) и `targetPeriodRef` защищают post-commit `actions.load`, `router.refresh()`, входящие `initial` и ручной `reload()` — при ошибке чтения или устаревшем снимке (включая другой период с `revision < receipt.aggregateRevision`) сохраняется `saved`, показывается ошибка и блокируется подготовка новых команд без авто-повтора `commit`; при `busy || review || unknown || isPeriodNavigating` переключение вкладок заблокировано, `frozen` не теряется (включая Back/Forward во время незавершённого `commit`), а после unlock URL/вкладка/`seed` согласованы; `activeDebtNotice` fail-closed; локальный `<Dialog>` закрывается при уходе с вкладки 1 без потери `BudgetDraftProvider`.
3. **AC-3 (Эргономика каждой вкладки):** 4-вариантная семантика карточек обязательств (`M2`), очистка поиска `×`, мобильный сброс фильтров, desktop-клик по названию строки, инлайн-загрузка истории, приоритет `Оплачено` и свёрнутые ревизии под простой кнопкой `История изменений` (0 регрессий `/savings`); компактная адаптивная полоса месяца со свёрнутым выбором, статичная сумма + `✎` со сбросом при смене месяца/commit, возврат скрытых «Позже» без БД, компактный `activeDebtNotice`, исторические решения; закрытая форма шаблонов с `Отмена`, сортировка активные-сверху/алфавит, компактный `CONFIG` `review → confirm`, корректный фокус при отмене.
4. **AC-4 (Терминология и i18n):** симметричная чистка `RU/DE/EN` на `/obligations`, Dashboard, `UpdateBudgetScreen` и пользовательских заголовках `/history` без изменения `history-screen.tsx`, `recurring.reason`, команд и хранимых данных.
5. **AC-5 (Полная верификация, CI, Finance Gate и браузерный D62 QA):**
   - **Локально / unit / build:** `pnpm lint`, `pnpm typecheck`, `TZ=UTC pnpm test` (вкл. `tests/hb031-obligations-tabs-ui.test.tsx` и 5 адаптированных файлов), `pnpm build`, `scripts/codex-quality/lint.cjs`.
   - **Обязательный CI-контур (`.github/workflows/ci.yml` и `docs-check.yml`):** `pnpm db:migrate` (×2), `pnpm test:integration` (PG18 + изолированный `DB17`), `TZ=America/Los_Angeles` subset, `node scripts/check-finance-coverage.mjs check` (с отдельно авторизованным LF SHA-256 refresh только `docs/TASKS.md` при его правке), `python3 scripts/check_agent_docs.py`.
   - **Реальное браузерное доказательство (Playwright / Chromium, отдельно от `jsdom`):** полный проход `tests/recurring-e2e/recurring.spec.ts` (`E-01`..`E-12`), целевой браузерный сценарий `Dec → Jan → Templates → Back/Forward` и практический D62 UI QA (`320×640` `visibleFull >= 1`, `1280×900` `>= 8` строк, `RU/DE/EN`, `light/dark`, touch targets `>= 44 px`, 0 overflow/clipping, клавиатурная навигация).

---

## 10. Обязательные проектные skills для этапов реализации и верификации

На этапе реализации и верификации `HB-031` (после отдельной авторизации владельца) обязательны к применению следующие проектные skills (приоритет: авторизация владельца > `BUSINESS_RULES.md`/ADR > архитектура/безопасность > `AGENTS.md`/конвенции > общие советы skills):

- `.agents/skills/verify-financial-invariants/SKILL.md` — проверка финансовых инвариантов (`BR-01`..`BR-11`, `D36`, `D56`, `D57`) и прогон верификационных команд;
- `.agents/skills/define-architecture/SKILL.md` — контроль границ слоёв `docs/architecture.json` и `tests/architecture.test.ts`;
- `.agents/skills/define-conventions/SKILL.md` — соблюдение проектных соглашений TypeScript, `bigint`-центов, `Europe/Berlin`, i18n и стиля тестов;
- `.agents/skills/configure-project/SKILL.md` — использование существующих команд верификации без изменения конфигов и зависимостей;
- `.agents/skills/security-best-practices/SKILL.md` — серверная авторизация, `key={scopeKey}`, строгий allowlist `parseObligationsQuery`, отсутствие клиентского хранения черновиков;
- `.agents/skills/vercel-react-best-practices/SKILL.md` — отсутствие лишних серверных запросов и эффектов, производный `isSeedFresh`, `useTransition`, чистая композиция;
- `.agents/skills/web-design-guidelines/SKILL.md` — тач-таргеты `>= 44 px`, `tabular-nums`, адаптивный перенос на `288px`, фокус, клавиатурная навигация, `RU/DE/EN` `light/dark` (в рамках `D62`);
- `.agents/skills/clean-code-ts-react/SKILL.md` — читаемость и структура нового TS/React-кода и новых тестов `tests/hb031-obligations-tabs-ui.test.tsx`;
- `.agents/skills/code-simplifier/SKILL.md` — **исключительно** на финальном ревью читаемости перед сдачей реализации, **строго в пределах новых и непосредственно изменённых ханков HB-031** (без рефакторинга стороннего кода и защищённых тестов).

---

## 11. Приложение — Симметричная таблица пользовательской терминологии (`RU/EN/DE`)

> Серверный ключ `recurring.reason`, ключи команд и хранимые исторические документы **не изменяются**.

| Ключ i18n | RU | EN | DE |
|---|---|---|---|
| `obligationsTabs.obligations` *(новый)* | `Обязательства` | `Obligations` | `Verpflichtungen` |
| `obligationsTabs.toAdd` *(новый)* | `К добавлению` | `To add` | `Zu prüfen` |
| `obligationsTabs.templates` *(новый)* | `Шаблоны` | `Templates` | `Vorlagen` |
| `dashboard.monthStartOffersLink` | `К добавлению` | `To add` | `Zu prüfen` |
| `dashboard.monthStartBody` | `Проверьте месяц в «Обновить бюджет», а регулярные обязательства — в разделе «К добавлению».` | `Start the month in Update budget and review recurring obligations under To add.` | `Monat unter «Budget aktualisieren» starten und regelmäßige Verpflichtungen unter «Zu prüfen» prüfen.` |
| `budgetUpdate.offersAfterTransitionLink` | `Перейти к разделу «К добавлению»` | `Go to To add` | `Zu «Zu prüfen» wechseln` |
| `financialHistory.templateTitle` | `Настройки шаблона обязательства` | `Obligation template settings` | `Einstellungen der Verpflichtungsvorlage` |
| `financialHistory.acceptTitle` | `Добавление регулярного обязательства` | `Recurring obligation added` | `Regelmäßige Verpflichtung hinzugefügt` |
| `financialHistory.declineTitle` | `Пропуск регулярного обязательства за месяц` | `Recurring obligation skipped for month` | `Regelmäßige Verpflichtung für Monat ausgelassen` |
| `recurring.periodContext` | `К добавлению за {month}` | `To add for {month}` | `Zu prüfen für {month}` |
| `recurring.title` | `Регулярные обязательства` | `Recurring obligations` | `Regelmäßige Verpflichtungen` |
| `recurring.accept` | `Добавить` | `Add` | `Hinzufügen` |
| `recurring.decline` | `Пропустить месяц` | `Skip month` | `Monat auslassen` |
| `recurring.later` | `Позже` | `Later` | `Später` |
| `recurring.editAmount` *(новый)* | `Изменить сумму` | `Edit amount` | `Betrag ändern` |
| `recurring.showHidden` *(новый)* | `Показать снова` | `Show again` | `Wieder anzeigen` |
| `recurring.hiddenCount` *(новый)* | `Скрыто на потом: {count}` | `Hidden for later: {count}` | `Für später ausgeblendet: {count}` |
| `recurring.decisionsTitle` *(новый)* | `Решения за {month} ({count})` | `Decisions for {month} ({count})` | `Entscheidungen für {month} ({count})` |
| `recurring.declineHint` | `Кнопка «Добавить» открывает проверку; обязательство и резерв создаются только после подтверждения. Если счёт уже оплачен и учтён в карте — «Пропустить месяц». «Позже» ничего не сохраняет.` | `Add opens a review; the obligation and reserve are created only after confirmation. If already paid and reflected in your card balance, choose Skip month. Later saves nothing.` | `«Hinzufügen» öffnet die Prüfung; Verpflichtung und Reserve entstehen erst nach Bestätigung. Wenn bereits bezahlt und im Kartenstand berücksichtigt, wählen Sie «Monat auslassen». «Später» speichert nichts.` |
| `recurring.noOffers` | `За {month} нет шаблонов к добавлению.` | `No templates to add for {month}.` | `Keine Vorlagen zum Prüfen für {month}.` |
| `recurring.noTemplates` *(новый)* | `Нет активных шаблонов.` | `No active templates.` | `Keine aktiven Vorlagen.` |
| `recurring.openTemplates` *(новый)* | `Открыть «Шаблоны»` | `Open Templates` | `«Vorlagen» öffnen` |
| `recurring.create` | `Новый шаблон` | `New template` | `Neue Vorlage` |
| `recurring.addTemplate` *(новый)* | `+ Новый шаблон` | `+ New template` | `+ Neue Vorlage` |
| `recurring.name` | `Название обязательства` | `Obligation title` | `Bezeichnung` |
| `recurring.edit` | `Изменить` | `Edit` | `Bearbeiten` |
| `recurring.disable` | `Отключить` | `Disable` | `Deaktivieren` |
| `recurring.enable` | `Включить` | `Enable` | `Aktivieren` |
| `recurring.reviewConfig` | `Проверить` | `Review` | `Prüfen` |
| `recurring.cancelEdit` *(новый)* | `Отмена` | `Cancel` | `Abbrechen` |
| `recurring.configOnly` | `Настройки шаблона влияют на месяцы без принятого решения. Уже созданные обязательства и сохранённые решения по месяцам не меняются.` | `Template settings apply to months without a saved decision. Existing obligations and saved monthly decisions remain unchanged.` | `Vorlageneinstellungen gelten für Monate ohne gespeicherte Entscheidung. Bestehende Verpflichtungen und gespeicherte Monatsentscheidungen bleiben unverändert.` |
| `recurring.declineReview` | `Пропустить обязательство за {month}. Обязательство, оплата, движение по карте и резерв не создаются. Другие месяцы проверяются отдельно.` | `Skip adding this obligation for {month}. No obligation, payment, card movement or reserve is created. Other months are reviewed separately.` | `Diese Verpflichtung für {month} auslassen. Es entstehen weder Verpflichtung noch Zahlung, Kartenbewegung oder Reserve. Andere Monate werden separat geprüft.` |
| `recurring.acceptReview` | `Будет создано одно неоплаченное обязательство с полным резервом. Остаток карты не списывается. Старые долги сохраняют резерв.` | `This creates one unpaid obligation with its full reserve. The card balance is not debited. Existing debts remain reserved.` | `Eine unbezahlte Verpflichtung mit vollständiger Reserve wird angelegt. Der Kartenstand wird nicht belastet. Bisherige Schulden bleiben reserviert.` |
| `recurring.acceptedConflict` | `За этот месяц обязательство уже добавлено. Повторное добавление или пропуск не сохранены.` | `This obligation was already added for that month. No duplicate or skip was saved.` | `Diese Verpflichtung wurde für diesen Monat bereits hinzugefügt. Weder eine weitere Anlage noch ein Auslassen wurde gespeichert.` |
| `recurring.declinedConflict` | `Этот месяц уже пропущен для шаблона. Обязательство и резерв не добавлены.` | `This month was already skipped for this template. No obligation or reserve was added.` | `Dieser Monat wurde für diese Vorlage bereits ausgelassen. Es wurden keine Verpflichtung und keine Reserve angelegt.` |
| `recurring.unnamedPayment` | `Обязательство` | `Obligation` | `Verpflichtung` |
| `management.clearSearch` *(новый)* | `Очистить поиск` | `Clear search` | `Suche leeren` |
| `management.historyToggle` *(новый)* | `История изменений` | `Change history` | `Änderungsverlauf` |
| `periodNavigation.pickMonth` *(новый)* | `Выбрать месяц` | `Choose month` | `Monat wählen` |
