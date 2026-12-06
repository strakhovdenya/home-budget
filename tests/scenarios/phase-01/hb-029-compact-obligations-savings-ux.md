# HB-029 — Компактное и сортируемое управление обязательствами и накоплениями (сценарии)

**Статус:** Done · **Приёмка владельцем: 2026-12-06** (независимое ревью ZIP **APPROVED 0/0/0/1**; автотесты и фокусная D62 QA подтверждены).  
**Трассировка:** [Issue #35](https://github.com/strakhovdenya/home-budget/issues/35), [План](../../../docs/planning/hb-029-compact-obligations-savings-ux.md), `BR-01`..`BR-07`, `D36–D44`, `D56–D57`, `D62`, [HB-018 сценарии](hb-018-obligations-savings.md), [HB-020 сценарии](hb-020-first-run-and-recurring-templates.md).  
**Соглашения:** только синтетические суммы в целочисленных центах EUR (`bigint` / канонические строковые центы), календарь `Europe/Berlin`; ноль автоматических финансовых записей на чтении, сортировке, поиске, фильтрации, раскрытии строки и переходе в `/update-budget`.

> [!NOTE]
> Сценарии `HB29-S01`..`HB29-S07` определяют автоматизированные модульные/UI-тесты и D62-проверки. Семантика Finance Gate (`tests/finance/coverage.json` и `scripts/check-finance-coverage.mjs`) не изменяется.

---

## Сценарии

### HB29-S01 — Одноимённые счета в смешанных статусах, честная сортировка, поиск и фильтры до пагинации (`50`)
- **GIVEN:** `today = 2026-12-06`, подтверждённый баланс `B = 250000` (`2026-12-05`), `A = { 2026-12: 250000 }`. Обязательства (`dueDate = null`, если не указано иное):
  - `O1` (`identityId = "uuid-9"`, `revisionId = "rev-1"`): `title = "Интернет"`, `originPeriod = "2026-11"`, `fundingPeriod = "2026-12"`, `original = 4500`, `outstanding = 4500`, `status = "UNPAID"`, `reserveFull = true`.
  - `O2` (`identityId = "uuid-1"`, `revisionId = "rev-2"`): `title = "Интернет"`, `originPeriod = "2026-12"`, `fundingPeriod = "2026-12"`, `original = 4500`, `outstanding = 4500`, `status = "UNPAID"`, `reserveFull = true`.
  - `O3` (`identityId = "uuid-2"`): `title = "Аренда"`, `originPeriod = "2026-12"`, `fundingPeriod = "2026-12"`, `original = 50000`, `outstanding = 50000`, `status = "UNPAID"`, `reserveFull = true`, `dueDate = "2026-12-01"`.
  - `O4` (`identityId = "uuid-0"`): `title = "Интернет"`, `originPeriod = "2026-10"`, `fundingPeriod = "2026-10"`, `original = 4500`, `outstanding = 0`, `status = "PAID"`, `reserveFull = false`.
  - Плюс `O5..O55` (`51` активная запись с названием `"Тест XX"`), всего активных `54` (`> 50`).
- **WHEN:**
  1. Открывается `/obligations` (по умолчанию фильтр `status = "UNPAID"`, сортировка `name_asc`).
  2. Пользователь перебирает `status = ""` (смешанные статусы) при `name_asc`, а также `origin_asc`, `origin_desc`, `funding_asc`, `funding_desc`, `amount_desc`, `due_asc`, поиск `"интернет"`, фильтр `originPeriod = "2026-11"` и унаследованную функцию `orderedItems([a, b], '', '')`.
- **THEN:**
  - По умолчанию показаны только активные (`UNPAID`, `O4` скрыт до переключения фильтра статуса).
  - При `status = ""` и `name_asc` на первом месте `"Аренда"` (`O3`), сразу следом **все три** одноимённых `"Интернет"` рядом в порядке `originPeriod`: `O4` (`2026-10`, `PAID`), `O1` (`2026-11`, `UNPAID`), `O2` (`2026-12`, `UNPAID`) — без разделения статусом и несмотря на `"uuid-0"`/`"uuid-1"`/`"uuid-9"`.
  - Каждый выбранный режим сортировки (`origin_asc`, `origin_desc`, `funding_asc`, `funding_desc`, `amount_desc`, `due_asc`) реально определяет первичный порядок элементов.
  - Поиск `"интернет"` и фильтр `originPeriod = "2026-11"` находят записи по полному массиву **до** пагинации `.slice(0, 50)`.
  - `O1`, `O2`, `O4` остаются независимыми строками с собственными `identityId`/`revisionId`, `originPeriod`, `fundingPeriod`.
  - `orderedItems` сохраняет совместимость с `HB18-B01` (`statusRank` -> `dueDate` nulls last -> `identityId`).
- **Negative assertions:** нет объединения одноимённых записей в одну сущность; нет второй дублирующей функции фильтрации; нет записей в БД; `B`, `A`, `R`, `S`, `F` неизменны.

### HB29-S02 — Безопасные `bigint`-итоги: `outstanding`, возможные без резерва, резервы, накопления, терминальные суммы и `int64`
- **GIVEN:** три синтетические фикстуры (`today = 2026-12-06`):
  - *(a) Разделение активных и терминальных итогов:* `B = 100000`, `A = { 2026-12: 100000 }`, `O1` (`UNPAID`, `ordinary`, `30000`, `reserveFull = true`), `O2` (`UNPAID`, `isPossible = true`, `15000`, `reserveFull = false`), `O3` (`UNPAID`, `isPossible = true`, `10000`, `reserveFull = true`), `O4` (`PAID`, `original = 20000`, `outstanding = 0`), `O5` (`CANCELLED`, `original = 25000`, `outstanding = 25000`, `reserveFull = false`); на `/savings`: `S1` (`ACTIVE`, `12000`), `S2` (`ACTIVE`, `8000`), `S3` (`RELEASED`, `0`).
  - *(b) Переполнение `int64` и некорректные значения:* две валидные `UNPAID` записи с невыбранными `isPossible` (`reserveFull = false`) и отдельно при `NO_OBSERVATION` по `5000000000000000000` центов (сумма `> MAX_CENTS`); аналогично для `ACTIVE` накоплений при `NO_OBSERVATION`; плюс случай с `INVALID_MONEY`.
  - *(c) Пагинация `> 50`:* `64` отфильтрованные записи (`visible = 50`).
- **WHEN:** вычисляются и отображаются итоги на `/obligations` и `/savings` во всех трёх фикстурах и при фильтре `CANCELLED` / `PAID` / `""`.
- **THEN:**
  - В *(a)* при `status = ""`: `outstanding = 55000` (`30000 + 15000 + 10000`, только `UNPAID`), `reserved = 40000` (`30000 + 10000`, только `UNPAID && reserveFull`), `possibleUnreserved = 15000` (`UNPAID && isPossible && !reserveFull`), историческая отменённая сумма (`cancelledUnpaid = 25000`) отделена от активных итогов без неоднозначного суммирования `original` для `PAID`/`CANCELLED`; при фильтре `CANCELLED`: активные `outstanding = 0`, `reserved = 0`, отдельно видна историческая сумма отменённых (`25000`); на `/savings`: `retained = 20000` (`ACTIVE` только) с явной пометкой, что накопления не входят в свободные средства.
  - В *(b)* `summarizeManagementItems` через `parseCentsString` и `addCents` возвращает `{ ok: false, code: 'MONEY_RANGE' }` (или `'INVALID_MONEY'`), экран **не падает** и отображает локализованную заглушку `t('totalOverflow')` / `t('unavailable')`, сохраняя отображение валидных строк.
  - В *(c)* полоса итогов явно различает `показано 50` и `всего найдено 64`, а суммы вычислены по всем `64` записям.
- **Negative assertions:** нет преобразования денег в `Number`; `CANCELLED` `O5` никогда не входит в активный `outstanding` или `reserved`; `S1 + S2` не прибавляется к `B` или `F`; дублирующие ревизии истории не суммируются.

### HB29-S03 — Inline-раскрытие, fail-closed при ошибке/пагинации/hasNewData, защита от гонок (`M1`–`M3`) и упрощённый refresh
- **GIVEN:** `today = 2026-12-06`, отфильтрованный список (`originPeriod = "2026-11"`, `search = "Интернет"`, `sort = "origin_asc"`, `visible = 50`), записи `O1` (`revisionId = "r1"`, `51` событие истории, включая `AMEND`, `FUNDING_TRANSFER` и `superseded`, в т.ч. `hasNewData = true` на границе пагинации) и `O2` (`revisionId = "r2"`).
- **WHEN:**
  1. *(Fail-closed при сбое, пагинации и `hasNewData`, retry):* пользователь раскрывает `O1`, `actions.history` возвращает ошибку (или падает дозагрузка второй страницы истории), либо приходит страница с `hasNewData = true` и тем же `knowledgeCut`; затем пользователь нажимает `Повторить` внутри раскрытой панели и получает успешную историю с `knowledgeCut === data.knowledgeCut` и `hasNewData = false`.
  2. *(Запоздавший ответ от другой записи и `suggestRelease`):* пользователь раскрывает `O1` / `S1` (медленный запрос `h1` или `propose`), затем переключается на `O2` / закрывает строку до завершения запроса.
  3. *(Упрощённый `refresh` / `onBudgetCommitted` при незавершённой загрузке истории):* `O1` раскрыта (`detailPending = true` или загружена история `r1`, `knowledgeCut = 10`); пользователь нажимает `Обновить данные` или срабатывает `onBudgetCommitted` с новыми данными (`knowledgeCut = 11`).
  4. *(Граница размонтирования маршрута):* пользователь переходит с `/obligations` в `/update-budget` и обратно.
- **THEN:**
  - В шаге 1 пока `history` загружается, **после ошибки первой страницы или дозагрузки (`detailError = true`)** и при `hasNewData = true` все кнопки действий (включая `PAID`/`AMEND`/`CANCELLED` и `considerRelease`) остаются **disabled** (`fail-closed`), список не скрывается; после успешного `Повторить` с `knowledgeCut === data.knowledgeCut` и `hasNewData = false` действия разблокируются.
  - В шаге 2 запоздавшие ответы истории и `suggestRelease` отбрасываются проверкой `generation === version.current` и привязкой `(identityId, revisionId)`: под `O2` не отображается история `O1`, а закрытый/переключённый элемент не запускает отложенный переход.
  - В шаге 3 при `refresh` или `onBudgetCommitted` устаревшая раскрытая панель закрывается (`expandedId = null`, `historyState = null`, `detailPending = false`) **без** зависания `pending = true` (когда более новый `list` уже завершён) и **без** цепочек автоматической дозагрузки истории, а фильтры, поиск, сортировка и `visible` сохраняются в памяти экрана.
  - В шаге 4 при размонтировании маршрута фильтры/поиск/раскрытая строка сбрасываются, а начатый черновик и `COMMIT_OUTCOME_UNKNOWN` сохраняются в `BudgetDraftProvider`.
- **Negative assertions:** ноль записей в `localStorage`/`sessionStorage`/`IndexedDB`/URL; ни один сбой истории не разрешает запуск финансового действия; нет автоматических цепочек перезагрузки истории после `refresh`.

### HB29-S04 — Обязательства: все действия, выбор одноимённой ревизии и синхронизация с `TemplateScreen`
- **GIVEN:** две одноимённые записи `O1` (`"Интернет"`, `2026-11`, `revisionId = "r1"`, `UNPAID`) и `O2` (`"Интернет"`, `2026-12`, `revisionId = "r2"`, `UNPAID`), терминальная `O3` (`PAID`), возможная `O4` (`isPossible = true`, `reserveFull = false`) и активное предложение `TemplateScreen` на `/obligations`.
- **WHEN:** пользователь раскрывает `O1` (после загрузки валидной истории), запускает `PAID` (и проверяет `PARTIAL_SETTLEMENT`, `AMEND`, `CANCELLED`), проверяет `O3` и `O4`, а также принимает предложение `TemplateScreen`.
- **THEN:**
  - Для `O1` в `requestEntry` передаётся строго `{ kind: 'OBLIGATION', identityId: O1.identityId, revisionId: 'r1', action: 'PAID' }` и переход на `/update-budget`, без перепутывания с `O2` (`r2`) и без авто-дебета `B`.
  - Для `O4` (`isPossible`) доступны `AMEND` (явный выбор `reserveFull`), `PARTIAL_SETTLEMENT`, `PAID`, `CANCELLED` без частичного резерва.
  - Для `O3` (`PAID`) показан статус read-only (`t('terminal')`) с полной историей.
  - Подтверждение в `TemplateScreen` вызывает `onBudgetCommitted`, что обновляет `ManagementScreen` до нового `knowledgeCut` (с закрытием устаревшей раскрытой строки) без перезагрузки страницы.
- **Negative assertions:** нет оплаты в 1 клик, нет авто-дебета `B`, нет `reopen` для `PAID`/`CANCELLED`.

### HB29-S05 — Накопления: все действия, дефицит и `considerRelease` (fail-closed)
- **GIVEN:** `today = 2026-12-06`, `B = 50000`, `A = { 2026-12: 50000 }`, `O1` (`UNPAID`, `reserved = 60000`), `S1` (`ACTIVE`, `15000`, `fundingPeriod = "2026-12"`, `F[2026-12] = -25000`, дефицит `25000`), `S2` (`RELEASED`, `0`).
- **WHEN:** пользователь открывает `/savings`, раскрывает `S1` (сначала при загружающейся/упавшей истории, затем после валидной загрузки), нажимает `considerRelease`, затем проверяет `S2`.
- **THEN:**
  - На `/savings` отсутствуют поля и кнопки обязательств (`dueDate`, `isPossible`, `PAID`, `CANCELLED`).
  - Пока история `S1` не загружена или упала — `AMEND`, `INCREASE`, `PARTIAL_RELEASE`, `FULL_RELEASE` и `considerRelease` заблокированы; после загрузки валидной истории нажатие `considerRelease` вызывает read-only `actions.propose(S1.identityId)` и передаёт `FULL_RELEASE` (`suggestedAmount = "15000"`) в `/update-budget`.
  - `S2` (`RELEASED`) остаётся read-only с полной историей.
- **Negative assertions:** `considerRelease` не освобождает средства автоматически и не меняет `B`.

### HB29-S06 — Устойчивость, `NO_OBSERVATION`, stale `knowledgeCut`, `dirty`/`UNKNOWN`, изоляция аккаунта и регрессии
- **GIVEN:** отдельные фикстуры: (a) `NO_OBSERVATION` с известными `O1 = 20000`, (b) `history.knowledgeCut !== data.knowledgeCut`, (c) `dirty` или `unknown` черновик в `BudgetDraftProvider`, (d) попытка чтения чужого аккаунта (`FORBIDDEN`).
- **WHEN:** открываются `/obligations` / `/savings`, выполняется `refresh`, попытка действия при `dirty`/`unknown` и запрос чужого `scope`.
- **THEN:**
  - В (a) отображается `t('noObservation')` без фиктивного `0,00 €` баланса карты; известные суммы и итоги отображаются точно.
  - В (b) действия заблокированы, показывается `t('newData')` с кнопкой `Обновить данные`.
  - В (c) диалог `draftTitle` / `unknownTitle` предотвращает тихую замену черновика или запуск при `UNKNOWN`.
  - В (d) возвращается безопасный отказ без утечки чужих данных; защищённые тесты (`tests/management-ui.test.tsx`, `tests/hb020-ui.test.tsx`, `tests/management.test.ts`, `tests/integration/management.test.ts`, `tests/i18n.test.ts`, `tests/architecture.test.ts`) проходят без изменений.
- **Negative assertions:** ноль записей в БД от операций чтения/фильтрации; ноль изменений защищённых тестов.

### HB29-S07 — Practical UI QA (`D62`): десктоп (`1280×900`, `900×800`, `1024×800`) и телефон `320×640`, компактный мобильный `AppShell`, `RU`/`DE`/`EN`, `light`/`dark`
- **GIVEN:** изолированный синтетический PostgreSQL и Playwright (`Chromium`), минимум `10` активных обязательств (включая одноимённые счета за разные месяцы и длинный 200-символьный заголовок) и `8` активных накоплений, а также закрытые записи (`PAID`/`CANCELLED`/`RELEASED`).
- **WHEN:**
  1. На десктопе `1280×900` и промежуточных ширинах `900×800` / `1024×800` проверяются обзор, адаптивная сетка фильтров без переполнения с учётом боковой панели, сортировка, раскрытие строки, пагинация истории, переход в `/update-budget` и возврат.
  2. На телефоне `320×640` проверяются компактная мобильная шапка `AppShell` (~48–56 px), начальный первый экран без прокрутки (с видимыми поиском, компактным контролом фильтров, итогами и первыми записями списка), раскрытие фильтров и строки по тапу с шевроном, а также открытие мобильного меню (`<Drawer>`) с навигацией, прокруткой, переключением языка/темы и кнопкой выхода.
  3. Проход выполняется в `RU`, `DE`, `EN` и `light`, `dark`, с фиксацией реальных скриншотов до и после сжатия мобильного `AppShell`, в свёрнутом и раскрытом состоянии.
- **THEN:**
  - На `1280×900` на `/obligations` и `/savings` без прокрутки видно не менее `8` обычных строк таблицы; на `900×800` и `1024×800` в `RU`/`DE`/`EN` отсутствует горизонтальное переполнение.
  - На `320×640` высота мобильной шапки `AppShell` составляет ~`48–56 px`, а на начальном непрокрученном экране уже видны первые записи управления; в мобильном `<Drawer>` доступны навигация, выбор языка, темы, статус сессии, выход и вертикальная прокрутка без обрезания и переполнения (`clipped: []`).
  - Отсутствует горизонтальный скролл (`scrollWidth <= clientWidth + 1`), touch-цели `>= 44px`, суммы используют `tabular-nums`, контраст читаем в `light` и `dark`.
- **Negative assertions:** нет сырых i18n-ключей, сырых enum-строк (`UNPAID`/`PAID`/`CANCELLED`/`RELEASED`), консольных ошибок и записей в `localStorage`/`sessionStorage`/`URL`.
