# HB-031 — Рабочая область `/obligations`: сценарии приёмки (R3)

- **Статус:** Done (Приёмка владельцем: 2026-12-09; независимое ревью реализации R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`) · **GitHub Issue:** [#41](https://github.com/strakhovdenya/home-budget/issues/41)
- **Утверждение плана R3:** независимое финальное ревью **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0** (архив `tmp/hb-031-plan-review-r3-20261208.zip`, SHA-256 `d98ab4863fee898cec08cae1bd135c93f9cc9889a7c276c7ba0f216313d5d1d1`, ветка `feat/issue-41-hb-031-obligations-workspace-ux`, база `cc304f45557fbc51860985b1cddcae0a1ffb603e`).
- **Трассировка:** [План HB-031](../../../docs/planning/hb-031-obligations-workspace-ux.md), `BR-01`..`BR-08`, `BR-10`, `BR-11`, `D36–D45`, `D55–D57`, `D62`, `Q-HB17-03`, [HB-020 сценарии](hb-020-first-run-and-recurring-templates.md), [HB-029 сценарии](hb-029-compact-obligations-savings-ux.md), [HB-030 сценарии](hb-030-guided-month-start-ux.md).
- **Соглашения:** синтетические суммы в целочисленных центах EUR (`bigint`), календарь `Europe/Berlin`, `0` изменений в `src/domain/**`, `src/infrastructure/**` и схеме БД; `0` записей в `localStorage`/`sessionStorage`/`IndexedDB` (кроме системного ключа темы `home-budget-mode`).

---

## Сценарии (`HB31-S01`..`HB31-S07`)

### HB31-S01 — Вкладки `/obligations`, строгий URL, `ManagementPage` ошибки, `scopeKey` и `NO_ACCOUNT`
- **GIVEN:**
  - Авторизованный владелец `owner-1` с единственным счётом `acc-1` (`scopeKey = 'owner-1:acc-1'`), `today = 2026-12-08`, `B = 100000` (`2026-12-08`), `A = { 2026-12: 100000 }`, `S = 0`, `O1` (`Аренда`, `original = '80000'`, `outstanding = '80000'`, `UNPAID`, `origin = funding = 2026-12`, `reserveFull = true`), включённый шаблон `T1` (`Интернет`, `4500`).
  - Отдельно: (а) сбой `management.list` (`STORAGE_ERROR`) при успешном `loadTemplates`; (б) `NO_ACCOUNT`; (в) неавторизованный пользователь.
- **WHEN:**
  1. Открывается `/obligations`, клики `К добавлению` → `Шаблоны` → `Back` → `Forward`.
  2. Открываются `/obligations?tab=to-add`, `/obligations?tab=templates`, `/obligations?period=2027-01&tab=to-add`, legacy `/obligations#monthly-offers` и `/obligations?period=2027-01`.
  3. Открываются невалидные URL: `/obligations?tab=invalid`, `/obligations?period=2026-13`, `/obligations?tab=to-add&owner=forged`.
  4. Открывается `/obligations` при ошибке `management.list`, при `NO_ACCOUNT` и без сессии.
- **THEN:**
  - На шаге 1 вкладка по умолчанию — `Обязательства`; клики по вкладкам делают `pushState` с **0** повторными вызовами `management.list` и `loadTemplates`; `initialPeriod` сохраняется в URL; `ObligationsWorkspace` использует `key={scopeKey}` (`'owner-1:acc-1'`).
  - На шаге 2 каждая ссылка открывает целевую вкладку; `#monthly-offers` активирует `К добавлению`; `/obligations?period=2027-01` открывает `Обязательства`, а при переключении на `К добавлению` сразу отображает `январь 2027`.
  - На шаге 3 невалидные/посторонние query отклоняются fail-closed без вызова `loadTemplates`; `parseDashboardQuery` не изменён.
  - На шаге 4: при сбое `management.list` во вкладке 1 отображается `Alert` + `RetryManagementLoad` (через `ManagementPage embedded` без дубля `<h1>`), а вкладки 2/3 остаются доступными; при `NO_ACCOUNT` `management.list` и `loadTemplates` вызываются **0** раз; без сессии — редирект `/login` до БД.
- **Negative assertions:** `0` БД-запросов на переключении вкладок; `0` записей в `localStorage`/`sessionStorage`; `period`/`tab` никогда не дают права доступа; `tests/auth-boundaries.test.ts` и `tests/shell.test.tsx` не изменены.

---

### HB31-S02 — Вкладка «Обязательства»: 4-вариантная финансовая семантика (`M2`/`M-3`), поиск, история (`M-4`) и `<Dialog>` (`M-5`)
- **GIVEN:** `today = 2026-12-08` (`24` дня), `B = 150000` (`2026-12-08`), `A = { 2026-12: 150000 }`, `S = 0`, **6** обязательств по доменному контракту `ManagementList` (включая реальную семантику `PAID` и `CANCELLED` из `tests/hb029-management-ui.test.tsx:80-114`):
  - `O1` (`Аренда`, `original = '80000'`, `outstanding = '80000'`, `UNPAID`, `isPossible = false`, `reserveFull = true`, `origin = funding = 2026-12`, `dueDate = null`);
  - `O2` (`Интернет`, `original = '4500'`, `outstanding = '4500'`, `UNPAID`, `isPossible = false`, `reserveFull = true`, `origin = 2026-11`, `funding = 2026-12`, `dueDate = 2026-12-15`);
  - `O3` (`Страховка`, `original = '12000'`, `outstanding = '12000'`, `UNPAID`, `isPossible = true`, `reserveFull = true`, `origin = funding = 2026-12`);
  - `O4` (`Ремонт`, `original = '10000'`, `outstanding = '10000'`, `UNPAID`, `isPossible = true`, `reserveFull = false`, `origin = funding = 2026-12`);
  - `O5` (`Связь`, `original = '2000'`, `outstanding = '0'`, `PAID`, `isPossible = false`, `reserveFull = false`, `origin = funding = 2026-11`);
  - `O6` (`Спортзал`, `original = '2500'`, `outstanding = '2500'`, `CANCELLED`, `isPossible = false`, `reserveFull = false`, `origin = funding = 2026-10`).
  - Итог при дефолтном фильтре `UNPAID`: `shown = 4`, `outstanding = 106500` (`1 065,00 €`), `reserved = 96500` (`965,00 €`), `possibleUnreserved = 10000` (`100,00 €`), `F = 53500`, `safeDailyLimit = floor(53500 / 24) = 2229` (`22,29 €`). При фильтре `Все статусы`: `shown = 6`, `cancelledUnpaid = 2500` (`25,00 €`), резерв `O5` и `O6` равен `0` (`0,00 €`).
- **WHEN:**
  1. Просмотр списка на mobile (`< lg`) и desktop (`>= lg`), затем переключение статуса на «Все статусы».
  2. Ввод `"Инт"` в поиск, очистка `×`, фильтрация по месяцу финансирования и сброс при свёрнутой панели фильтров.
  3. Раскрытие `O1` (кликом по названию на desktop / карточке на mobile) при отложенном `actions.history` с `cursor !== null`; затем раскрытие `История изменений` и проверка `more`.
  4. Открытие локального диалога незавершённого черновика (`entry !== null` при dirty/UNKNOWN в `BudgetDraftProvider`), затем внешняя деактивация вкладки 1 (`popstate` на `tab=to-add`) и возврат на вкладку 1.
- **THEN:**
  - `O1` показывает `Декабрь 2026` и `Полный резерв` (без дубля «Не оплачено» при фильтре `UNPAID`); `O2` — `Исх. ноябрь 2026 · Фин. декабрь 2026 · Полный резерв · 15.12.2026`; `O3` — `Возможное · Весь остаток зарезервирован` (**никогда** «Не зарезервировано»); `O4` — `Возможное · Не зарезервировано`.
  - При «Все статусы» `O5` показывает `Оплачено · Не зарезервировано` (`outstanding = 0`, `reserved = 0`), `O6` — `Отменено · Не зарезервировано` (`reserved = 0`, итог включает `cancelledUnpaid = 25,00 €`).
  - `×` очищает поиск в 1 тап; `Сбросить фильтры` доступна при свёрнутой панели на mobile.
  - Во время загрузки истории виден инлайн-индикатор `Загрузка…` и `actionsDisabled = true`; после ответа порядок кнопок: `Оплачено` (`contained`) → `Частичная оплата` → `Изменить` → `Отменить` (`text`/`error`).
  - `historyCut`, `detailError` и `hasNewData` видны сразу; кнопка раскрытия ревизий имеет простую подпись `История изменений` (без ложного `total` при `cursor !== null`), и только после клика по ней появляются карточки ревизий и `Показать ещё`.
  - На шаге 4 локальный `<Dialog>` закрывается при деактивации вкладки 1, при этом черновик / `UNKNOWN` recovery внутри `BudgetDraftProvider` остаются **нетронутыми**.
- **Negative assertions:** нет ложного «Без резерва» у `O3`; нет ложного `total` в кнопке истории; нет ослабления `actionsDisabled`; нет кнопки `Предложения ↓`; нет регрессий `/savings`.

---

### HB31-S03 — Вкладка «К добавлению»: компактный месяц, `✎`, `activeDebtNotice`, «Позже» и свежесть по `CommitReceipt.aggregateRevision` (`M-5`, `R2-M2`)
- **GIVEN:** `today = 2026-12-08` (`24` дня), `B = 100000`, `A = { 2026-12: 100000 }`, `S = 0`, `revision = '5'`, активный долг `O1` (`Интернет`, `origin = 2026-11`, `funding = 2026-12`, `outstanding = '4500'`, `UNPAID`, `reserveFull = true`); включённые шаблоны за `2026-12`: `T1` (`Интернет`, `4500`), `T2` (`Садик`, `5000`); решение за `2026-12`: `D1` (`Мобильная связь`, `DECLINE`, переименованный текущий шаблон — `Текущая связь`).
- **WHEN:**
  1. Открытие `К добавлению`; нажатие `Позже` на `T1` и `T2`, затем `Показать снова`.
  2. На `T1` клик `✎`, ввод `50,00`, клик `Добавить` → `Подтвердить` (`receipt.aggregateRevision = '6'`).
  3. Отдельная ветка сбоя/устаревания чтения после успешного `commit`: `actions.commit` возвращает `ok` с `receipt.aggregateRevision = '6'`, но последующий `actions.load('2026-12')` возвращает `STORAGE_ERROR`; затем (а) приходит входящий `initial` другого периода `2026-11` с устаревшей `revision = '5'`, (б) ручной `reload()` возвращает `revision = '5'`, и только затем (в) `reload()` / `initial` приносит `revision = '6'` для актуального `currentTargetPeriod`.
  4. На `T2` клик `Пропустить месяц` → `Подтвердить`.
  5. Раскрытие `Выбрать месяц`, выбор `Январь 2027`, клик `Показать` (вкл. проверку сброса открытого `✎` при смене периода и блокировки кнопок во время `isPeriodNavigating`).
- **THEN:**
  - На шаге 1 выбор месяца/года свёрнут; суммы статичны (`45,00 €`, `50,00 €`); `T1` показывает компактный fail-closed `activeDebtNotice`; `Решения за декабрь 2026 (1)` свёрнут; `Показать снова` возвращает обе карточки с **0** запросов к БД.
  - На шаге 2 `Добавить` открывает `review` без записи; после `Подтвердить` создаётся `O2` (`origin = funding = 2026-12`, `5000`, `reserveFull = true`, `dueDate = null`), `B = 100000`, `O1` (`4500`, `2026-11`) сохранён, `T1` в `configs` остаётся `4500`, `editingAmountIds` сброшен, на смонтированной вкладке `Обязательства` обновляются `R = 9500`, `F = 90500`, `safeDailyLimit = floor(90500 / 24) = 3770` (`37,70 €`).
  - На шаге 3: зелёный баннер успешного сохранения остаётся видимым, показана честная ошибка обновления, подготовка новых команд заблокирована (`isSeedFresh === false`, без авто-повтора `actions.commit`); **ни входящий снимок другого периода `2026-11` с `revision = '5'` (`5n < 6n`), ни `reload()` с `revision = '5'` не снимают защиту и не заменяют `seed`**; защита снимается только после получения снимка для `currentTargetPeriod` с `BigInt(revision) >= 6n`.
  - На шаге 4 `DECLINE` не меняет `B/A/R/F`; при отсутствии неразобранных позиций `Решения за декабрь 2026` автоматически раскрыт и показывает историческое `Мобильная связь` (`HB20-UX05`).
  - На шаге 5 во время `isPeriodNavigating` действия карточек и вкладки отключены, заголовок остаётся `Декабрь 2026`; после перехода на `/obligations?tab=to-add&period=2027-01` (с `revision >= confirmedRevision`) `editingAmountIds`, `amounts` и `hidden` сброшены.
- **Negative assertions:** нет списания `B`; нет создания обязательства до `Подтвердить`; нет повторного авто-коммита или подготовки новой команды на устаревшем `seed`; **устаревший снимок другого периода (`originPeriod !== oldOrigin`, `BigInt(revision) < BigInt(receipt.aggregateRevision)`) не снимает пост-коммит защиту**; при расхождении `scopeKey`/`revision` или `home-budget:management-revision` `activeDebtNotice` скрывается fail-closed.

---

### HB31-S04 — Вкладка «Шаблоны», единый владелец состояния (`H1`) и фокус при отмене (`M-5`)
- **GIVEN:** `today = 2026-12-08`, `configs = [T_disabled("Абонемент", 3000, false), T_enabled_b("Электричество", 6500, true), T_enabled_a("Интернет", 4500, true)]`.
- **WHEN:**
  1. Открытие `Шаблоны`.
  2. `+ Новый шаблон` → ввод `"Вода"`, `"25,00"` → `Проверить` → `Подтвердить` → переход на `К добавлению`.
  3. Возврат на `Шаблоны`, клик `Изменить` у `"Интернет"` → `Проверить` → `Назад` (проверка фокуса), затем `Отмена`.
  4. Клик `Отключить` у `"Интернет"` (при закрытой форме!) → `Назад` (проверка фокуса), затем снова `Отключить` → `Подтвердить` → проверка `К добавлению`.
- **THEN:**
  - Форма закрыта по умолчанию; сортировка: `Интернет` (`Включён`), `Электричество` (`Включён`), ниже `Абонемент` (`Отключён`, приглушённый).
  - После успешного `CONFIG` (`receipt.aggregateRevision`) и успешного свежего `actions.load('2026-12')` (`BigInt(revision) >= BigInt(receipt.aggregateRevision)`) в едином `TemplateScreen` `"Вода"` сразу видна в `К добавлению` без доп. запроса при клике по вкладке (а при сбое/устаревании `actions.load` — честная ошибка и блокировка новых команд через `isSeedFresh === false`).
  - При отмене `review` от открытой формы (`isFormOpen === true`) фокус возвращается на `titleInput`; при отмене `review` от строчной кнопки `Отключить` (`isFormOpen === false`) фокус возвращается на контейнер вкладки `Шаблоны` (не в `document.body`).
  - После `Отключить` → `Подтвердить` `"Интернет"` переходит в нижнюю группу и исчезает из `К добавлению` (без изменения существующих обязательств и прошлых решений).
- **Negative assertions:** нет второго экземпляра `TemplateScreen` и дублирующего `actions.load`; нет прямого сохранения `CONFIG` без `review → confirm`; `B/A/R/F` не меняются.

---

### HB31-S05 — Защита `review`, `frozen`, Back/Forward во время незавершённого `commit` и `UNKNOWN` unlock (`H-1`, `M1`, `R2-M1`, `R2-M2`)
- **GIVEN:** `today = 2026-12-08`, открыта вкладка `К добавлению` за `2026-12` (`initialPeriod = '2026-12'`, `requestedPeriod = '2026-12'`, `seed.revision = '5'`), тестируются: (I) незавершённый `await actions.commit(...)` для `T1` (`Интернет`, `5000`, итоговый `receipt.aggregateRevision = '6'`), и (II) `COMMIT_OUTCOME_UNKNOWN` с восстановлением через `status()` / `retry()`.
- **WHEN:**
  1. Открытие `review` для `T1` — попытка клика по вкладкам и навигации месяца.
  2. *(Ветка I — Back/Forward во время незавершённого `commit`, `R2-M1`):* клик `Подтвердить` запускает отложенный `actions.commit(frozen)` (ещё не разрешён); **пока `commit` в полёте**, происходит Back (`popstate` + rerender с `targetPeriod = '2026-11'` и устаревшим `initial` `originPeriod = '2026-11'`, `revision = '5'`); затем `actions.commit` разрешается `ok` с `receipt.aggregateRevision = '6'`.
  3. *(Ветка II — `UNKNOWN` + `popstate` + `status()`/`retry()`, `R2-M1`/`R2-M2`):* `actions.commit` возвращает `COMMIT_OUTCOME_UNKNOWN`; во время `UNKNOWN` происходит `popstate` (подвид A: `/obligations?tab=obligations`; подвид B: `/obligations?tab=to-add&period=2026-11` с входящим устаревшим `initial` `originPeriod = '2026-11'`, `revision = '5'`); затем пользователь нажимает `Проверить исходный результат` (`status` → `null`) и `Повторить исходное подтверждение` (`retry` → `ok`, `receipt.aggregateRevision = '6'`).
- **THEN:**
  - Во время `review`, незавершённого `commit` и `UNKNOWN` вкладки и полоса месяца `disabled`, панель остаётся видимой (`displayedTab = lockedTab`) без циклов `window.history`, а `frozen.current` сохраняет исходные `requestId`, `originPeriod = '2026-12'`, `fundingPeriod = '2026-12'`, `amountCents = '5000'`.
  - В ветке I после завершения `actions.commit`: `committed(receipt)` читает **живой** `targetPeriodRef.current === '2026-11'` (а не устаревший `'2026-12'` из замыкания до `await`!) и запрашивает `actions.load('2026-11')`; входящий устаревший `initial` (`2026-11`, `revision = '5' < '6'`) **отклоняется** и не снимает защиту; подготовка новых команд остаётся заблокированной, пока `seed.originPeriod === '2026-11'` и `BigInt(seed.revision) >= 6n`.
  - В ветке II `retry()` отправляет **идентичную** замороженную команду; после снятия лока:
    - в подвиде A: `displayedTab` согласуется с `window.location.search` (`obligations`), `ManagementScreen` обновлён через `onBudgetCommitted`;
    - в подвиде B: `committed(receipt)` не запрашивает устаревший `'2026-12'`, устаревший снимок `'2026-11'` с `revision = '5' < '6'` не снимает защиту (`isSeedFresh === false`), и только свежий снимок `'2026-11'` с `BigInt(revision) >= 6n` согласует URL (`tab=to-add&period=2026-11`), вкладку и `seed` и разрешает новые команды.
- **Negative assertions:** нет потери `frozen.current`; нет создания нового `requestId`; `committed()` после `await` не использует устаревший период из замыкания до `await`; **устаревший снимок другого периода (`revision = '5' < receipt.aggregateRevision = '6'`) не заменяет `seed` и не разрешает подготовку команд**; нет `localStorage`/`sessionStorage`; нет ложного обещания восстановления после `F5` (`Q-HB17-03`).

---

### HB31-S06 — Сквозная терминология (`/obligations`, Dashboard, `UpdateBudgetScreen`, `/history`)
- **GIVEN:** локали `ru`, `de`, `en`; сценарии Dashboard (`monthStartPending = true`), `UpdateBudgetScreen` (`lastSavedMode = 'FRESH_START'`), 3 вкладки `/obligations` и `/history` с записями `TEMPLATE_CONFIG`, `TEMPLATE_ACCEPT`, `TEMPLATE_DECLINE`.
- **WHEN:** рендерятся указанные экраны во всех 3 локалях.
- **THEN:**
  - Dashboard и `UpdateBudgetScreen` ссылаются на `/obligations?tab=to-add` без слов `предложения`/`offers`/`Angebote`.
  - Вкладки строго: `Обязательства / К добавлению / Шаблоны` (`RU`), `Obligations / To add / Templates` (`EN`), `Verpflichtungen / Zu prüfen / Vorlagen` (`DE`).
  - На `/history` обновлены исключительно пользовательские заголовки (`financialHistory.templateTitle`, `acceptTitle`, `declineTitle`) без изменения `history-screen.tsx`, `recurring.reason`, ключей команд и хранимых доказательств.
- **Negative assertions:** нет сырых ключей перевода или enum-строк; нет изменений `history-screen.tsx` и сохранённых записей.

---

### HB31-S07 — Реальный браузерный E2E и практический D62 UI QA (`320×640` и `1280×900`, `RU/DE/EN`, `light/dark`)
- **GIVEN:** изолированный синтетический PostgreSQL + Playwright (`Chromium`) с нормативной фикстурой (10+ обязательств, включая `UNPAID`, `isPossible` с/без резерва, `PAID`, `CANCELLED`; 3 активных + 1 отключённый шаблон; 1 одноимённый долг; 1 решение за месяц).
- **WHEN:**
  1. Выполняется полный проход `tests/recurring-e2e/recurring.spec.ts` (`E-01`..`E-12`) с interaction-only адаптациями.
  2. Выполняется **целевой браузерный сценарий навигации (`H-1`)**: `/obligations` → `К добавлению` (Dec) → `→` (Jan, проверка блокировки на переходе и смены URL `?tab=to-add&period=2027-01`) → `Шаблоны` (проверка сохранения `period=2027-01` и 0 лишних серверных запросов) → `Back` (Jan `К добавлению`) → `Back` (Dec `К добавлению`) → `Forward` → `Forward` (Jan `Шаблоны`).
  3. Выполняется практический D62 проход касаниями (`320×640`, `hasTouch: true`) и мышью (`1280×900`) во всех 3 локалях (`RU/DE/EN`) и обеих темах (`light/dark`), включая клавиатурную навигацию.
- **THEN:**
  - Все `E-01`..`E-12` зелёные со 100% исходных финансовых/БД-проверок.
  - Целевой браузерный сценарий подтверждает корректную работу Next.js App Router `pushState` + `router.push` + `popstate` с согласованными URL, вкладкой и `seed.originPeriod`.
  - На `320×640` на вкладке `Обязательства` полностью видна минимум `1` карточка (`visibleFull >= 1`); на `1280×900` — минимум `8` строк. На всех 3 вкладках в `RU/DE/EN` `light/dark`: `scrollWidth <= clientWidth + 1` (компактный перенос строк `flexWrap` на `288px` без сжатия кнопок), touch-цели `>= 44 px`, `tabular-nums`, 0 обрезаний, 0 ошибок консоли.
- **Negative assertions:** `0` записей в `localStorage`/`sessionStorage`/`IndexedDB` (кроме `home-budget-mode`); `0` недоступных/перекрытых контролов.
