# Отчёт о верификации HB-029 (Issue #35)

**Задача:** `HB-029` · **GitHub Issue:** [#35](https://github.com/strakhovdenya/home-budget/issues/35)  
**Ветка:** `feat/issue-35-hb-029-compact-management`  
**Статус:** Done — Приёмка владельцем (2026-12-06; финальное ревью ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 1**, SHA-256 `19560023589eca6d426b17884558b7272c515eacd458872eb61236b0ceaf4aa4`)  
**Дата:** 2026-12-06

---

## 1. Проверка замечаний финального ревью (`R2-M1`, `R2-M2`, `R2-M3`, `L1`)

Все 4 замечания проверены независимо по коду и тестам — по каждому вынесено решение **`AGREED`**:

1. **`R2-M1` (`AGREED`) — [management-screen.tsx](../../src/features/management/management-screen.tsx):**
   - **Факт в коде:** `expandedItem` искался по всему `items`, а фильтрация, поиск или сброс фильтров (`displayed = filtered.slice(0, visible)`) не вызывали `closeExpanded()`. Пока `actions.propose` оставался незавершённым, сокрытие раскрытого накопления фильтром не увеличивало `version.current`, и запоздавший ответ мог инициировать переход в `/update-budget`.
   - **Исправление:** вычислен `expandedDisplayed = expandedId !== null && displayed.some(item => item.identityId === expandedId)` и добавлен `useEffect`, вызывающий `closeExpanded()` при `expandedId !== null && !expandedDisplayed` (увеличивает `version.current`, сбрасывает `expandedId`, `historyState`, `detailError`, `detailPending`).
   - **Доказательство:** тест `R2-M1 invalidates pending suggestRelease when filtering hides the expanded saving` в [hb029-management-ui.test.tsx](../../tests/hb029-management-ui.test.tsx).

2. **`R2-M2` (`AGREED`) — [preferences.tsx](../../src/shared/ui/preferences.tsx) и [app-shell.tsx](../../src/features/shell/app-shell.tsx):**
   - **Факт в коде:** `Preferences` использовал `direction={{ xs: 'column', sm: 'row' }}` при `minWidth: 150` + `160` (`>= 326 px`), тогда как мобильный `<Drawer>` ограничен `width: 'min(320px, 90vw)'` (внутренняя ширина `272 px`). На экранах `600–899 px` (включая `768 px`) селекторы пытались встать в строку и выходили за ширину выдвижного меню.
   - **Исправление:** в `Preferences` добавлен опциональный проп `stacked = false`; внутри мобильного `<Drawer>` передан `<Preferences stacked />` (`direction="column"` на любых ширинах до `900 px`), при этом десктопная шапка и экран настроек оставлены без изменений.
   - **Доказательство:** Playwright-проверка `768×800` (`DE light`) в Docker — селектор `Darstellung` расположен строго под `Sprache` (`themeBox.y > langBox.y + langBox.height - 1`), ширина внутри `Drawer`: `scrollWidth === clientWidth === 320`, скриншот `screenshots/mobile-drawer-768-de-light.png`.

3. **`R2-M3` (`AGREED`) — [management-screen.tsx](../../src/features/management/management-screen.tsx):**
   - **Факт в коде:** при `useMediaQuery(theme.breakpoints.up('md'))` на `900×800` и `1024×800` таблица и боковая панель `264 px` оставляли для 8 столбцов `572–696 px`, вызывая посимвольные переносы немецких заголовков столбцов (`Statu/s`, `Reservie/rt`).
   - **Исправление:** порог табличного представления переведён на `theme.breakpoints.up('lg')` (`1200 px`), а `compactCellSx`, `compactHeadCellSx`, `gridTemplateColumns` и `whiteSpace: 'nowrap'` десктопных ячеек упрощены до одного десктопного варианта без адаптивных табличных костылей. Ниже `1200 px` (`320 px`, `768 px`, `900 px`, `1024 px`) переиспользуется существующий компактный список с шевроном.
   - **Доказательство:** Playwright-проверки на `900×800` и `1024×800` (`DE dark`) и `1280×900` (`RU light`, `DE dark`) — `overflowX: 0`, `clipped: []`, нет переносов заголовков, `9` видимых строк обязательств и `8` строк накоплений в таблице на `1280×900`.

4. **`L1` (`AGREED`) — [layout-history.ts](../../tests/e2e/support/layout-history.ts):**
   - **Факт в коде:** `preferenceScope` проверял `trigger.isVisible()` (`openMenu`) до проверки `dialog.isVisible()`. Пока модальный `<Drawer>` открыт, MUI ставит `aria-hidden="true"` на фон страницы, из-за чего `trigger` исключается из дерева доступности и `trigger.isVisible()` может вернуть `false`.
   - **Исправление:** сначала проверяется `dialog.isVisible()`, и только если диалог закрыт, проверяется и нажимается `trigger` (существующие assertions в [layout-history.ts](../../tests/e2e/support/layout-history.ts) и [layout.spec.ts](../../tests/layout-e2e/layout.spec.ts) сохранены без изменений).

---

## 2. Итоги предыдущего раунда (`M1`–`M5` и мобильный `AppShell`)

- **`M1`–`M5` (`AGREED`):** сохранены раздельные `listPending`/`detailPending`, `latestLoadedRef` + `applyLoadedList` (`M1`), `generation`-защита `suggestRelease` (`M2`), строгий `actionsDisabled` с `hasNewData` и `detailError` (`M3`), очищенный мобильный UX без `intro`, `showAllItems`, дублей месяцев/резервов и без неоднозначного `terminalOriginal` (`M5`).
- **Мобильный `AppShell`:** компактная мобильная шапка `53 px` (до сжатия на `320×640` было `0` записей на первом экране; после — `1` полная / `2` видимых записи на `/obligations` и `2` полных / `3` видимых на `/savings`), контролы `Preferences` (`stacked`) и `sessionControl` перенесены в нижнюю прокручиваемую секцию мобильного `<Drawer>`.

---

## 3. Пропорциональная верификация (после финальных правок)

| Проверка | Команда | Результат |
|---|---|---|
| **Codex Quality Lint** | `node scripts/codex-quality/lint.cjs ...` (`management-screen.tsx`, `preferences.tsx`, `app-shell.tsx`, `hb029-management-ui.test.tsx`, `layout-history.ts`) | **PASS** (`exit 0`, 0 нарушений) |
| **TypeScript (хост)** | `pnpm.cmd exec tsc -p .../scratch/tsconfig.check.json --noEmit` | **PASS** (`exit 0`) |
| **Регрессии управления и оболочки** | `pnpm.cmd exec vitest run tests/shell.test.tsx tests/hb029-management.test.ts tests/hb029-management-ui.test.tsx tests/management-ui.test.tsx tests/hb020-ui.test.tsx tests/management.test.ts tests/i18n.test.ts tests/architecture.test.ts` | **PASS (`8` файлов, `95/95` тестов)**: `shell` `22/22`, `hb029-management` `5/5`, `hb029-management-ui` `16/16` (вкл. `R2-M1`), `management-ui` `11/11`, `hb020-ui` `17/17`, `management` `16/16`, `i18n` `7/7`, `architecture` `1/1` |
| **Изолированный Docker: ESLint, `next typegen`, `tsc`, `next build` и фокусный Playwright QA** | `node hb029-docker-qa.mjs` (`postgres:18` для сида браузерной QA-сессии + `mcr.microsoft.com/playwright:v1.65.0-noble`, без `tmp/`) | **PASS (`exit 0`)**: `migrate` (`1.6s`), `eslint . --max-warnings=0` (`9.5s`), `next typegen` (`0.8s`), `tsc --noEmit` (`21.2s`), `next build` (`36.9s`), `d62-playwright-qa` (`22.5s`: `18` проверок, `overflowX: 0`, `clipped: []`, `smallTargetCount: 0`, `overflowOffenders: []`, `rawEnums: []`, `storageKeys: []`, `consoleErrors: []`) |

### Фокусная браузерная QA (`Chromium` + `next start`, после финальных правок)
- **`320×640` (`hasTouch: true`, реальные `tap()` нажатия, `RU light` и `EN dark`):**
  - Высота `<header>`: **`53 px`**; на начальном экране `/obligations` видны `1` полная (`2` частично) запись, на `/savings` — `2` полных (`3` частично).
  - Реальные `.tap()` клики раскрывают и закрывают `Фильтры и сортировка`, раскрывают строку по шеврону, открывают мобильный `<Drawer>`, прокручивают до `Выйти`, переключают тему (`light → dark → light`) и язык (`ru → en → ru`) и переходят в `/savings`. Дополнительно проверены `/`, `/history`, `/update-budget` (`overflowX: 0`).
- **`768×800` (`hasTouch: true`, `DE light`):**
  - Открытие `<Drawer>` по tap: `Preferences` выстроены строго вертикально (`Sprache` над `Darstellung`), `scrollWidth === clientWidth === 320`, `scrollHeight === clientHeight === 800`, без переполнения.
- **`900×800` и `1024×800` (`DE dark`):**
  - `< lg` использует существующий компактный список вместо таблицы: на фактических скриншотах без прокрутки видны **`3` полные карточки управления и часть `4`-й** (`overflowX: 0`, `clipped: []`, без переносов табличных заголовков). *(Исправление неблокирующего замечания Low 1: исходный селектор `ul li` в D62-скрипте также захватывал `7` пунктов бокового меню навигации `<aside> nav ul li`, давая `10`/`11` в JSON-отчёте; в синтетическом QA-скрипте селектор исправлен на `main ul li` без повторного прогона браузерного QA поверх уже принятых скриншотов).*
- **`1280×900` (`RU light`, `DE dark`):**
  - Существующая десктопная таблица: **`9`** видимых строк без прокрутки на `/obligations`, **`8`** на `/savings`, `overflowX: 0`, проверен переход `Оплатить полностью` → `/update-budget` и возврат, а также соседство одноимённых `"Интернет"` в `Все статусы`.

---

## 4. Ранее выполненные проверки и ограничения

- Финансовый расчётный код (`src/domain/**`), `management-reader.ts`, миграции/схема БД, Auth.js, `tests/finance/coverage.json` и `docs/TASKS.md` в этом финальном раунде не изменялись; ранее (до этих presentation-правок) проходили `tests/integration/management.test.ts` (PG18), `tests/finance-coverage.test.ts` (`99/99`) и `TZ=America/Los_Angeles`. Согласно требованиям пропорциональной проверки они не повторялись повторно в данном раунде, при этом полный CI остаётся обязательным перед публикацией.
- Полный браузерный сценарий `tests/layout-e2e/layout.spec.ts` (`scripts/e2e/run.ts` на WebKit/HTTPS) отдельно не запускался (**NOT EXECUTED**); поведение открытого модального диалога и смены языка/темы внутри `<Drawer>` подтверждено в Playwright `Chromium` (`hasTouch: true`) и модульных тестах `tests/shell.test.tsx`.
