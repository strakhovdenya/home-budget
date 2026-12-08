# HB-031 / Issue #41 — Отчёт о верификации реализации (приёмка и релизная финализация R3)

- **Задача / Issue:** `HB-031` · [GitHub Issue #41](https://github.com/strakhovdenya/home-budget/issues/41)
- **Статус в `docs/TASKS.md`:** `Done` — **Приёмка владельцем:** `2026-12-09` (независимое ревью R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`)
- **Даты верификации:** R1/R2 — `2026-12-08`; R3 целевая верификация и релизная финализация — `2026-12-09`
- **Ветка:** `feat/issue-41-hb-031-obligations-workspace-ux`
- **Базовый коммит (`HEAD`):** `cc304f45557fbc51860985b1cddcae0a1ffb603e`
- **Утверждённый план R3:** [docs/planning/hb-031-obligations-workspace-ux.md](hb-031-obligations-workspace-ux.md) и [tests/scenarios/phase-01/hb-031-obligations-workspace-ux.md](../../tests/scenarios/phase-01/hb-031-obligations-workspace-ux.md) (`HB31-S01`..`HB31-S07`)
- **Исходный утверждённый архив планирования R3:** `tmp/hb-031-plan-review-r3-20261208.zip` (SHA-256: `d98ab4863fee898cec08cae1bd135c93f9cc9889a7c276c7ba0f216313d5d1d1`)
- **Принятый архив реализации R3:** `tmp/hb-031-implementation-review-r3-20261208.zip` (SHA-256: `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`)
- **Статус релизных гейтов на момент фиксации документации:** обязательные предрелизные браузерные прогоны (`scripts/e2e/run.ts --auth`, `scripts/e2e/finance-run.ts --verify`, `scripts/e2e/recurring-run.ts --verify`), hosted GitHub Actions (`CI` + `docs-check`) для PR HEAD и merged `main` SHA, а также проверка существующего деплоя Vercel выполняются после заморозки отпечатка и протоколируются в PR, Issue `#41` и финальном релизном отчёте (без пост-merge правок закоммиченной документации).
- **Авторизованный отпечаток `docs/TASKS.md` (нормализованный LF SHA-256):**
  - при регистрации (`Ready`, 2026-12-08): `b60aeef6edd786f925d2b9f3934d80576c9b1180626bed2804776e82a56554b5`;
  - на этапе `Review` (2026-12-08): `cfb188b1e0b6f422ce03b1f4c2917734ea0c2ae6ab5745847e82dcd4b7faa6ab`;
  - финальный (`Done`, 2026-12-09): см. запись `docs/TASKS.md` в `tests/finance/coverage.json` (обновлён **только** этот один ключ без изменения семантики Finance Gate).

---

## 1. Проверка границ и соблюдения инвариантов

### 1.1. Неприкосновенные пути (`0` изменений)
Проверено через `git status --short` и `git diff --stat cc304f45557fbc51860985b1cddcae0a1ffb603e`:
- `src/domain/**` — **0 изменений** (вся денежная математика в `bigint`-центах EUR, резервы, D36 `ALL_PERIODS`, H/K, переходы месяцев, `recurring.reason` и исторические версии не затронуты);
- `src/infrastructure/**` — **0 изменений** (репозитории PostgreSQL, блокировки `FOR UPDATE`, Auth.js + allowlist не затронуты);
- `drizzle/**` — **0 изменений** (схема БД и миграции `0000`..`0005` не затронуты);
- `docs/architecture.json`, `scripts/**`, `package.json`, `pnpm-lock.yaml`, `tsconfig.json`, `eslint.config.mjs`, `vitest*.config.ts`, `next.config.ts` — **0 изменений**;
- `src/app/page.tsx`, `src/app/savings/page.tsx`, `src/app/history/page.tsx`, `src/features/history/history-screen.tsx`, `src/shared/ui/app-shell.tsx`, `src/features/budget-updates/budget-draft-provider.tsx`, `src/features/dashboard/period-navigation.tsx`, `src/features/dashboard/presentation.ts` — **0 изменений**;
- Защищённые тесты (`tests/auth-boundaries.test.ts`, `tests/architecture.test.ts`, `tests/finance-coverage.test.ts`, `tests/finance-fingerprint.test.ts`, `tests/integration/**`, `tests/dashboard.test.tsx`, `tests/financial-history-ui.test.tsx`, `tests/shell.test.tsx` и др.) — **0 изменений**.

### 1.2. Полная инвентаризация изменённых и новых файлов

**Новые файлы реализации (`4`):**
- `src/features/obligations/presentation.ts` — строгий парсер query (`parseObligationsQuery`, `parseObligationsSearch`, `obligationsHref`, `isObligationsTab`).
- `src/features/obligations/obligations-workspace.tsx` — единая трёхвкладочная оболочка `/obligations`, единый `<h1>`, keep-mounted `ManagementScreen` (или `managementFallback`), единый `TemplateScreen`, shallow `pushState`/`popstate` (0 запросов к БД при переключении вкладок), `#monthly-offers` fallback, `displayedTab = isLocked ? lockedTab : activeTab`, `isPeriodNavigating`, синхронизация URL при разблокировке.
- `src/features/recurring/pending-month-bar.tsx` — компактная адаптивная панель выбора месяца с `<Collapse>` для произвольного выбора месяца/года и тач-целями `>= 44 px`.
- `src/features/recurring/template-views.tsx` — чистые презентационные панели `PendingObligationsPanel`, `TemplatesCatalogPanel` и `sortTemplatesForDisplay` без собственного финансового состояния.

**Изменённые файлы реализации (`6`):**
- `src/app/obligations/page.tsx` — серверная авторизация (`NO_ACCOUNT` fail-closed без чтения `management.list` / `loadTemplates`), строгий разбор `searchParams`, передача `initialTab`, `initialPeriod`, `requestedPeriod`, `scopeKey` и независимого fallback.
- `src/app/management-page.tsx` — добавлен опциональный `embedded?: boolean` для встроенного режима на `/obligations` с сохранением `/savings` без изменений.
- `src/features/management/management-screen.tsx` — `showHeading`, закрытие только локального `<Dialog>` при `isActive === false` без сброса `BudgetDraftProvider`, удаление `monthlyOffersAnchor`, очистка поиска `×` и мобильный быстрый сброс фильтров, 4-состояния 2-строчной мобильной карточки обязательства, клик по названию строки на десктопе, инлайновая индикация загрузки деталей, приоритетный порядок действий (`PAID` первым, `CANCELLED` как `text`/`error`), сворачиваемая история ревизий под нейтральной кнопкой `historyToggle`, компактный десктопный заголовок/таблица для `OBLIGATION` (без изменения `/savings`).
- `src/features/recurring/template-screen.tsx` — единый владелец состояния обеих вкладок, монотонный порог `confirmedRevision` (`bigint`) из `CommitReceipt.aggregateRevision`, `targetPeriodRef`, `isAcceptableSnapshot`, производный `isSeedFresh`, сброс `editingAmountIds` при смене периода и коммите, закрытая по умолчанию форма `isFormOpen`, корректный возврат фокуса при отмене.
- `src/features/dashboard/dashboard-screen.tsx` — переход на `/obligations?tab=to-add`.
- `src/features/budget-updates/update-budget-screen.tsx` — переход на `/obligations?tab=to-add`.

**Изменённые i18n-каталоги (`3`):**
- `src/shared/i18n/messages/ru.json`
- `src/shared/i18n/messages/en.json`
- `src/shared/i18n/messages/de.json`
(Симметричный набор ключей по §11 плана; `monthlyOffersAnchor` удалён; `recurring.reason` сохранён без изменений.)

- **Новые и адаптированные тесты (`1` новый + `5` авторизованных interaction-only адаптаций):**
  - `tests/hb031-obligations-tabs-ui.test.tsx` (новый, `15` тестов после R3 — `9` базовых + `3` регрессии R2 для `M1`/`M2`/`M3` + `3` регрессии R3 для `M2.1`/`M2.2`/`L2`, покрывает `HB31-S01`..`HB31-S06`);
- `tests/e2e/support/recurring-proof.ts` (адаптация хелперов выбора вкладок/формы);
- `tests/recurring-e2e/recurring.spec.ts` (адаптация навигации по вкладкам в `E-01`..`E-12` + браузерный тест `HB31-S07`);
- `tests/hb020-ui.test.tsx` (адаптация interaction к вкладкам/форме);
- `tests/hb029-management-ui.test.tsx` (адаптация раскрытия истории ревизий);
- `tests/hb030-month-start-ui.test.tsx` (адаптация ссылок `/obligations?tab=to-add` и вкладок).

**Документация и манифест (`4`):**
- `docs/TASKS.md` (статус `HB-031` переведён в `Review`);
- `tests/finance/coverage.json` (обновлён **только** LF SHA-256 для `docs/TASKS.md`);
- `docs/planning/hb-031-obligations-workspace-ux.md` (утверждённый план R3);
- `tests/scenarios/phase-01/hb-031-obligations-workspace-ux.md` (утверждённые сценарии `HB31-S01`..`HB31-S07`);
- `docs/planning/hb-031-verification.md` (настоящий отчёт).

---

## 2. Матрица покрытия сценариев `HB31-S01`..`HB31-S07` и критериев приёмки `AC-1`..`AC-5`

| Сценарий / AC | Покрытые проверки | Фактический результат (финальное дерево) |
|---|---|---|
| `HB31-S01` (`AC-1`, `AC-5`): 3 вкладки, дефолт `obligations`, строгий query-парсинг, deep links, `#monthly-offers`, fail-closed `NO_ACCOUNT`, `key={scopeKey}`, 0 БД-запросов при смене вкладки | `tests/hb031-obligations-tabs-ui.test.tsx` (`9/9`), `tests/auth-boundaries.test.ts` (`17/17`), `tests/hb030-month-start-ui.test.tsx` (`19/19`) | **PASS** |
| `HB31-S02` (`AC-2`): единый `TemplateScreen`, блокировка вкладок/месяцев при `busy`/`review`/`unknown`, `targetPeriodRef`, монотонный `confirmedRevision` (`bigint`), сохранность `UNKNOWN`-команды и `requestId`, fail-closed при устаревшем снапшоте и ошибке чтения после коммита | `tests/hb031-obligations-tabs-ui.test.tsx` (`9/9`), `tests/hb020-ui.test.tsx` (`17/17`), `tests/recurring-e2e/recurring.spec.ts` (`E-01`..`E-12`, включая `E-07`/`E-08` lock overlap и `E-09` `UNKNOWN`) | **PASS** |
| `HB31-S03` (`AC-3`): 4 состояния карточки обязательства, сброс поиска и фильтров, клик по названию строки, инлайн-загрузка истории, приоритет `PAID`, сворачиваемая история ревизий без счётчика, закрытие только `<Dialog>` при уходе со вкладки, `/savings` не затронут | `tests/hb031-obligations-tabs-ui.test.tsx`, `tests/hb029-management-ui.test.tsx` (`16/16`), `tests/management.test.ts` (`16/16`), `tests/hb029-management.test.ts` (`5/5`) | **PASS** |
| `HB31-S04` (`AC-4`): «К добавлению» — компактная панель месяца, редактирование суммы по клику `✎` со сбросом на смене месяца/коммите, обратимое локальное «Позже» (`0` запросов в БД), исторические названия решений, компактный fail-closed `activeDebtNotice`, безопасный возврат фокуса | `tests/hb031-obligations-tabs-ui.test.tsx`, `tests/hb020-ui.test.tsx`, `tests/hb030-month-start-ui.test.tsx`, `E-01`..`E-12` | **PASS** |
| `HB31-S05` (`AC-4`): «Шаблоны» — закрытая по умолчанию форма, сортировка (включённые сверху по алфавиту), `CONFIG` 2-шаговый `review → confirm`, безопасный фокус при `Отмена`, `CONFIG` не меняет существующие обязательства и решения | `tests/hb031-obligations-tabs-ui.test.tsx`, `tests/hb020-ui.test.tsx`, `tests/recurring.test.ts` (`7/7`), `E-04`/`E-11` | **PASS** |
| `HB31-S06` (`AC-5`): терминология RU/DE/EN, симметричность ключей, ссылки `/obligations?tab=to-add` с Dashboard и `UpdateBudgetScreen`, неизменность `recurring.reason` и `/history` | `tests/hb031-obligations-tabs-ui.test.tsx`, `tests/dashboard.test.tsx` (`34/34`), `tests/financial-history-ui.test.tsx` (`23/23`), `tests/shell.test.tsx` (`22/22`) | **PASS** |
| `HB31-S07` (`AC-1`, `AC-2`, `D62`): реальный браузер — `Dec → Jan → Templates → Back/Forward` сохраняет период без лишних записей; практическая UI QA `320×640` и `1280×900` (RU/DE/EN, светлая/тёмная) | `tests/recurring-e2e/recurring.spec.ts` (`HB31-S07`: **passed**), D62 Playwright QA (`8/8` **PASS**) | **PASS** |

---

## 3. Сводка прогонов R1 (`R1 BASELINE EVIDENCE` — историческая база до правок R2)

> **Статус относительно дерева R2:** все прогоны этого раздела выполнены на дереве R1 (`tmp/hb-031-implementation-review-20261208.zip`, SHA-256 `78b21707c7e350db3971bb5d977178e7152269898975929e2164b92315bcce48`) и **не перезапускались в R2**, за исключением целевого набора проверок, приведённого в разделе **7** (**FRESH R2 PASS**). Полный обязательный релизный/CI-контур (включая Finance Gate) выполняется на этапе публикации/PR после отдельной авторизации владельца.

Все прогоны R1 выполнялись с использованием исключительно синтетических данных и изолированных одноразовых Docker-контейнеров (`postgres:18` и `mcr.microsoft.com/playwright:v1.65.0-noble`). Производственная БД Neon, реальные банковские данные и секреты не использовались.

### 3.1. Локально воспроизведённые проверки CI, Finance Gate и E2E (R1 BASELINE)

| Проверка | Среда и точная команда | Результат (R1 BASELINE) |
|---|---|---|
| Документация и навыки | `python scripts/check_agent_docs.py` (хост) | **R1 PASS** (`22` core files, `10` Codex skills, `architecture.json`) — *перезапущено в R2* |
| Codex quality lint (`checkChanges`) | `scripts/codex-quality/lint.cjs` по всем `16` изменённым/новым `.ts`/`.tsx` файлам | **R1 PASS** (`16/16` файлов, `0` нарушений) — *R2 файлы перепроверены* |
| Codex quality hooks tests | `node --test --test-reporter=tap tests/tooling/codex-quality-hooks.test.mjs` | **R1 PASS** (`28/28`, `fail 0`, `skipped 0`, `34.5s`) |
| ESLint (полный, 0 предупреждений) | Изолированный Docker-снимок (без gitignored `tmp/`): `pnpm lint` (`eslint . --max-warnings=0`) | **R1 PASS** (`exit 0`, `8.9s`) — *R2 файлы перепроверены* |
| TypeScript + Next typegen | Изолированный Docker-снимок: `pnpm typecheck` (`next typegen && tsc --noEmit`) | **R1 PASS** (`exit 0`, `18.7s`) — *R2 `tsc --noEmit` перезапущен* |
| Unit / Component / Architecture (`TZ=UTC`) | Изолированный Docker-снимок: `TZ=UTC pnpm exec vitest run --maxWorkers=2 --testTimeout=30000 --reporter=default --reporter=json --outputFile=/tmp/hb015/unit.json` *(см. примечание о WSL2 ниже)* | **R1 PASS** (`75/75` файлов, **`1275/1275`** тестов, `91.15s`) |
| Production build | Изолированный Docker-снимок: `pnpm build` (`next build`) | **R1 PASS** (`exit 0`, `26.6s`) |
| PostgreSQL 18 миграции (×2, идемпотентность) | Изолированный Docker PG18: `pnpm db:migrate` (1-й и 2-й прогоны) | **R1 PASS** (`exit 0` × 2: `1.3s`, `1.1s`) |
| PostgreSQL 18 интеграционные тесты | Изолированный Docker PG18: `pnpm exec vitest run --config vitest.integration.config.ts --maxWorkers=2 --reporter=default --reporter=json --outputFile=/tmp/hb015/integration.json` | **R1 PASS** (`18/18` файлов, **`559/559`** тестов, `235.70s`) |
| Timezone verification (`TZ=America/Los_Angeles`) | Изолированный Docker-снимок: `TZ=America/Los_Angeles` 16 файлов из `.github/workflows/ci.yml` | **R1 PASS** (`16/16` файлов, **`552/552`** тестов, `5.00s`) |
| Изолированный `DB17` | Изолированный Docker PG18 (`HB_DB17_ISOLATED=1`): `vitest run --config vitest.integration.config.ts -t DB17` | **R1 PASS** (`2 passed \| 557 skipped (559)`, `14.54s`) |
| Finance Gate (`check-finance-coverage.mjs`) | Изолированный Docker-снимок: `init` → `record unit` → `record integration` → `record timezone` → `check` | **R1 PASS** (`exit 0`; `596` сценариев, `803` обязательств, `1171` ссылок; `unit: 1275`, `integration: 559`, `timezone: 552`; отпечаток `docs/TASKS.md` подтверждён) |
| Браузерный сценарий `HB31-S07` | Изолированный Docker PG18 + Chromium (`next start` + `playwright test tests/recurring-e2e/recurring.spec.ts -g "HB31-S07"`) | **R1 PASS** (`1/1 passed`, `5.5s`) |
| Recurring Playwright E2E `E-01`..`E-12` | `node --import tsx scripts/e2e/recurring-run.ts --verify` (изолированный Docker PG18 + Chromium) | **R1 PASS** (`HB21 E PASS`; `E-01`..`E-12`, `E-07`/`E-08` lock overlap, `migrate-1/2`, `lint-E`, `typecheck`, `own-next-build`, `E-unit`, `E-pg`; отчёт `tmp/hb021-e-reports/d71400d39b3afc35c1fd147fc86faa42/report.json`) |
| Практическая D62 UI QA (`320×640` и `1280×900`) | Изолированный Docker PG18 + Chromium против живого `next start` (**`8` конкретных комбинаций из `12` декартовых**: см. точную матрицу в §4; скрипт и раннер приложены в `evidence/hb031-d62-qa.mts` и `evidence/hb031-d62-run.mjs`) | **R1 PASS** (`8/8`, `0` сбоев, `15` скриншотов проверены визуально) |

**Подробная сверка ключевых unit-файлов из `unit-utc.log` (без двойного подсчёта — все входят в `75/75` / `1275/1275`):**
- `tests/hb031-obligations-tabs-ui.test.tsx`: `9/9`
- `tests/hb020-ui.test.tsx`: `17/17`
- `tests/hb029-management-ui.test.tsx`: `16/16`
- `tests/hb030-month-start-ui.test.tsx`: `19/19`
- `tests/hb029-management.test.ts`: `5/5`
- `tests/management.test.ts`: `16/16`
- `tests/recurring.test.ts`: `7/7`
- `tests/architecture.test.ts`: `1/1`
- `tests/auth-boundaries.test.ts`: `17/17`
- `tests/finance-coverage.test.ts`: `99/99`
- `tests/finance-fingerprint.test.ts`: `27/27`
- `tests/dashboard.test.tsx`: `34/34`
- `tests/financial-history-ui.test.tsx`: `23/23`
- `tests/shell.test.tsx`: `22/22`

### 3.2. Примечания по среде выполнения и отличия от hosted CI
1. **Hosted GitHub Actions CI (`ci.yml` / `docs-check.yml`):** **`NOT RUN`** для неопубликованных локальных изменений (коммит, push и PR намеренно не выполнялись по инструкции владельца). Все проверки из `.github/workflows/ci.yml` воспроизведены локально в чистом изолированном Docker-контейнере.
2. **CLI-флаги Vitest в WSL2 Docker (`--maxWorkers=2 --testTimeout=30000`):** в первом локальном прогоне внутри WSL2 Docker без ограничения воркеров конкуренция CPU вызывала ложные таймауты `5000ms` у UI-тестов; запуск с CLI-параметрами `--maxWorkers=2 --testTimeout=30000` (без изменения `vitest.config.ts` или тестов) прошёл чисто `75/75` (`1275/1275` тестов за `91.15s`), а интеграционный прогон с `--maxWorkers=2` прошёл чисто `18/18` (`559/559` тестов за `235.70s`).
3. **Изоляция gitignored `tmp/` на Windows-хосте:** локальный каталог `tmp/` содержит прежние архивы и намеренно поломанные синтаксические фикстуры (`tmp/code-quality-hooks-review/.../syntax.ts`), поэтому полный `eslint .`, `tsc --noEmit` и `next build` выполнялись в чистом Docker-снимке без `tmp/` (конфигурация репозитория не менялась, локальные файлы `tmp/` не удалялись).

---

## 4. Практическая D62 UI QA: выявленные и устранённые визуальные дефекты

В ходе первого браузерного прогона D62 против живого `next start` на синтетической фикстуре (10 обязательств: 8 `UNPAID`, включая обычные, возможные с резервом/без резерва и с разными `origin`/`funding`, 1 `PAID`, 1 `CANCELLED`; 4 шаблона: 3 активных, 1 отключённый; 1 сохранённое решение `DECLINE`; 1 пересекающееся активное обязательство для `activeDebtNotice`) были обнаружены **два реальных визуальных дефекта** и затем ещё один краевой дефект при проверке скриншотов:

1. **Плотность десктопной таблицы (`1280×900`, `HB31-S07`):** в первом прогоне на `1280×900` умещались `6` строк (RU) и `7` строк (EN/DE) вместо требуемых `>= 8`.
   - *Исправление:* в `src/features/management/management-screen.tsx` (только для `kind === 'OBLIGATION'` при `!showHeading`, без изменения `/savings`) на `md+` строка действий `[Создать][Обновить]` размещена в одну линию с компактной карточкой остатка карты (`direction={{ xs: 'column', md: 'row-reverse' }}`), уменьшен вертикальный отступ стека (`sm: 0.75`) и уплотнены вертикальные отступы ячеек (`py: 0` при `minHeight: 44` у интерактивных кнопок); в `src/features/obligations/obligations-workspace.tsx` отступ стека уменьшен с `1.5` до `1`.
2. **Обрезка правого края вкладки «Шаблоны» на мобильном `320×640` (RU):** в первом прогоне последняя буква вкладки «Шаблоны» подрезалась из-за ширины 3 русских вкладок в `288px`.
   - *Исправление:* в `src/features/obligations/obligations-workspace.tsx` настроены компактные мобильные отступы и размер шрифта вкладок (`px: { xs: 0.625, sm: 2 }`, `fontSize: { xs: '0.75rem', sm: '0.9375rem' }`, `minHeight: 44`), добавлена автоматическая проверка `tabsOverflowX <= 1`.
3. **Горизонтальный скролл внутри `TableContainer` на RU `1280×900`:** промежуточный фикс с `minWidth: 240` на колонке названия вытеснил правую колонку со стрелкой раскрытия за край `TableContainer` (обнаружено при визуальном просмотре PNG).
   - *Исправление:* убран `minWidth: 240`, горизонтальный padding ячеек таблицы уменьшен до `px: 0.75`, в D62 добавлена программная проверка `tableOverflowX <= 1`.

### Финальные измерения D62 QA (`8/8 PASS` в R1 BASELINE, `0` сбоев; `4` декартовых комбинации `NOT RUN`)

Покрыты все 3 локали (`ru`, `en`, `de`) на обоих вьюпортах (`320×640` и `1280×900`) и обе темы (`light`, `dark`) на обоих вьюпортах (**`8` конкретных комбинаций** из `12` возможных; **не выполнялись (`NOT RUN`)**: `en/dark@320×640`, `en/light@1280×900`, `de/light@320×640`, `de/dark@1280×900`). В рамках практического D62 (`docs/DECISIONS.md#practical-ui-qa--owner-2026-11-17`) данного покрытия достаточно; скрипт и раннер для воспроизведения измерений включены в пакет R2 (`evidence/hb031-d62-qa.mts`, `evidence/hb031-d62-run.mjs`, `evidence/d62-summary.json`).

| Локаль / Тема / Вьюпорт | `overflowX` (3 вкладки) | `tabsOverflowX` | `tableOverflowX` | Плотность (`cards` / `rows`) | `minTapTargets` (<44px) | `storageKeys` / `consoleErrors` |
|---|---|---|---|---|---|---|
| `ru` / `light` / `320×640` | `0 / 0 / 0` | `0` | `0` | `2` полных карточки (`>= 1`) | `[]` | `[]` / `[]` |
| `ru` / `dark` / `320×640` | `0 / 0 / 0` | `0` | `0` | `2` полных карточки (`>= 1`) | `[]` | `[]` / `[]` |
| `en` / `light` / `320×640` | `0 / 0 / 0` | `0` | `0` | `2` полных карточки (`>= 1`) | `[]` | `[]` / `[]` |
| `de` / `dark` / `320×640` | `0 / 0 / 0` | `0` | `0` | `2` полных карточки (`>= 1`) | `[]` | `[]` / `[]` |
| `ru` / `light` / `1280×900` | `0 / 0 / 0` | `0` | `0` | `8 / 8` строк (`>= 8`) | `[]` | `[]` / `[]` |
| `ru` / `dark` / `1280×900` | `0 / 0 / 0` | `0` | `0` | `8 / 8` строк (`>= 8`) | `[]` | `[]` / `[]` |
| `en` / `dark` / `1280×900` | `0 / 0 / 0` | `0` | `0` | `8 / 8` строк (`>= 8`) | `[]` | `[]` / `[]` |
| `de` / `light` / `1280×900` | `0 / 0 / 0` | `0` | `0` | `8 / 8` строк (`>= 8`) | `[]` | `[]` / `[]` |

Интерактивные сценарии на RU light (`320×640` и `1280×900`) — очистка поиска `×`, раскрытие строки и истории ревизий, редактирование суммы через `✎`, скрытие «Позже» и «Показать снова», открытие и «Отмена» формы шаблона, клавиатурная навигация вкладок — также прошли (`interactiveOk: true`).

**Репрезентативные скриншоты в пакете ревью (`15` PNG):**
- `obligations-{ru-light,ru-dark,de-dark}-320x640.png` и `obligations-{ru-light,ru-dark}-1280x900.png`
- `to-add-{ru-light,ru-dark,de-dark}-320x640.png` и `to-add-{ru-light,ru-dark}-1280x900.png`
- `templates-{ru-light,ru-dark,de-dark}-320x640.png` и `templates-{ru-light,ru-dark}-1280x900.png`

---

## 5. Применённые проектные навыки (`.agents/skills/`)

Перед реализацией и на этапах верификации прочитаны и применены пропорционально утверждённому объёму:
1. `create-planning-doc` — сохранён утверждённый контракт R3 без перепланирования.
2. `create-scenarios` — сохранены и проверены все сценарии `HB31-S01`..`HB31-S07`.
3. `verify-financial-invariants` — подтверждено отсутствие изменений в финансовом домене, пройдены `Finance Gate`, `TZ=America/Los_Angeles`, `PG18` и `DB17`.
4. `define-architecture` — соблюдены направления зависимостей (`app → features → domain → shared/pure`), пройден `tests/architecture.test.ts`.
5. `define-conventions` — `bigint`-сравнение `confirmedRevision`, строгие контракты, симметричные i18n-ключи RU/DE/EN, отсутствие новых зависимостей и сторов.
6. `configure-project` — использованы штатные команды проверки и изолированная Docker-среда без изменения конфигураций репозитория.
7. `security-best-practices` — сохранён серверный fail-closed `NO_ACCOUNT`, `requireOwnedAccount`, изоляция `scopeKey`, отсутствие хранения финансовых данных в `localStorage`/`sessionStorage`, пройден `tests/auth-boundaries.test.ts`.
8. `vercel-react-best-practices` — единый владелец состояния, `useTransition` для смены периода, отсутствие лишних DB-запросов на переключении вкладок.
9. `web-design-guidelines` — практическая проверка D62 на `320×640` и `1280×900`, контрастность светлой/тёмной тем, тач-цели `>= 44 px`, отсутствие клиппинга и переполнения.
10. `clean-code-ts-react` — явные guard clauses, отсутствие вложенных тернарников, читаемые границы компонентов (`obligations-workspace`, `pending-month-bar`, `template-views`).
11. `code-simplifier` — финальная проверка читаемости строго в рамках изменённых hunks HB-031 (`codex-quality/lint.cjs` `16/16 PASS`, `0` нарушений).

---

## 6. Коррекция R2 по результатам независимого ревью R1 (`CHANGES REQUESTED`: `0/0/3/1`)

Независимое ревью R1 (`tmp/hb-031-implementation-review-20261208.zip`, SHA-256 `78b21707c7e350db3971bb5d977178e7152269898975929e2164b92315bcce48`) подтвердило архитектуру, финансовую модель и UX, выявив `3` замечания `Medium` (`M1`–`M3`) и `1` замечание `Low` (`L1`). Все замечания независимо проверены по исходному коду и устранены минимальными точечными правками (`3` файла кода/тестов + настоящий отчёт; `docs/TASKS.md` и `tests/finance/coverage.json` не менялись).

### 6.1. Вердикты и исправления по замечаниям `M1`, `M2`, `M3`, `L1`

1. **`M1` — `AGREED` (Расхождение отображаемой суммы и подготовленного `ACCEPT`-payload):**
   - *Воспроизведение по коду:* `src/features/recurring/template-views.tsx:249` всегда рендерил `formatMoney(offer.amountCents, locale)`, тогда как `handleToggleEditAmount` (`template-screen.tsx:552–559`) сохранял `amounts[offer.id]`, а `decide` (`template-screen.tsx:425–428`) готовил `ACCEPT` из `inputCents(amounts[source.id] ?? euro(source.amountCents), locale)`. После редактирования `45,00 → 50,00` и сворачивания редактора карточка показывала `45,00 €`, а `Добавить` готовило `5000` центов.
   - *Исправление:* в `src/features/recurring/template-views.tsx` добавлен чистый хелпер `resolveOfferAmountDisplay`, переиспользующий `inputCents` (`bigint`-парсинг без плавающей точки, проверка `> 0n` в точном соответствии с `parseTemplateInput`) и `formatMoney`. Валидная правка отображается как отформатированная сумма (`50,00 €`); невалидный/пустой/нулевой ввод отображается в цвете `error.main` (`raw.trim() || '—'`) без молчаливой подстановки `offer.amountCents`, а нажатие `Добавить` завершается штатной ошибкой `recurring.error` без открытия review и без записи. Сброс на смене периода и после `committed()` сохранён.
   - *Регрессия:* `HB31-S04 R2-M1` в `tests/hb031-obligations-tabs-ui.test.tsx` (`PASS`).

2. **`M2` — `AGREED` (Входящая ошибка загрузки периода не видна и не восстанавливается с активной вкладки):**
   - *Воспроизведение по коду:* эффект синхронизации `initial` (`src/features/recurring/template-screen.tsx:226–249`) завершался ранним `return` при `!initial.ok`, оставляя `error === ''` и прежний снимок декабря без объяснения; на вкладке «Шаблоны» (`showToAdd === false`) отсутствовала кнопка повторного чтения `reload()`.
   - *Исправление:* в `src/features/recurring/template-screen.tsx` добавлены `loadFailed` (включённый в предикат `isSeedFresh`) и `lastInitialRef`/`latestInitialRef` для точной обработки новых входящих `initial` без перезаписи успешного `reload()`/`committed()` и без нарушения `busy`/`review`/`unknown`. При `!initial.ok` выставляется локализованная ошибка через `initialErrorKey(initial.code)` (с различением `UNAUTHORIZED` → `authError`, `FORBIDDEN`/`ACCOUNT_SELECTION_REQUIRED` → `scopeError`, прочих → `storageError`; аналогично `STORAGE_ERROR` добавлен в `failureMessageKey`), `saved` и `confirmedRevision` сохраняются; при `loadFailed && !isPeriodMatchedSeed` устаревшие предложения прошлого месяца скрываются (`pendingSeed = null`, `displayPeriod = currentTargetPeriod`), чтобы не выдавать декабрь за январь; под `<Alert role="alert">` (вне самого `role="alert"`, чтобы сохранить точный `alert.textContent` для `HB20-A01/B04`) при `error && !unknown && !review && !isSeedFresh` рендерится кнопка восстановления `management.retry` («Повторить» / `Retry` / `Erneut versuchen`), вызывающая существующий `reload()` на обеих вкладках («К добавлению» и «Шаблоны»).
   - *Регрессия:* `HB31-S02/S04/S05 R2-M2` в `tests/hb031-obligations-tabs-ui.test.tsx` (`PASS`, покрыты `To add`, `Templates`, `FORBIDDEN` vs `STORAGE_ERROR` и сохранность замороженной `UNKNOWN`-команды).

3. **`M3` — `AGREED` (Устаревшая подсказка `activeDebtNotice` при известном устаревании `seed`):**
   - *Воспроизведение по коду:* `canShowActiveDebtHints` (`src/features/recurring/template-screen.tsx:648–654`) проверял `activeObligations.revision === seed.revision` без проверки `isSeedFresh`. После коммита с `receipt.aggregateRevision = '6'` и неуспешного post-commit `actions.load` оба источника оставались на ревизии `'5'`, и устаревшая подсказка продолжала показываться.
   - *Исправление:* в `canShowActiveDebtHints` добавлен существующий предикат `isSeedFresh` при полном сохранении всех прежних проверок (`hasTrustedScope`, `activeObligations`, `seed`, `activeObligations.revision === seed.revision`, `isFreshRelativeToList`) и без единого дополнительного запроса в БД.
   - *Регрессия:* `HB31-S02/S04 R2-M3` в `tests/hb031-obligations-tabs-ui.test.tsx` (`PASS`).

4. **`L1` — `AGREED` (Точность описания покрытия D62 и воспроизводимость доказательств):**
   - *Исправление:* в §3.1 и §4 выше уточнена формулировка — явно указаны `8` выполненных комбинаций из `12` и перечислены `4` невыполненные (`NOT RUN`); в пакет R2 включены фактический скрипт и раннер `evidence/hb031-d62-qa.mts` и `evidence/hb031-d62-run.mjs` вместе с `evidence/d62-summary.json` и `15` скриншотами.

### 6.2. Локальное упрощение (§4 дисциплины сложности)
- В `src/features/recurring/template-screen.tsx` выделен узкий локальный хелпер `applyAcceptableSeed(next, clearHiddenAlways)`, объединивший три идентичных блока сброса period-scoped состояния и очистки `loadFailed`/`error` в непосредственно изменённых для `M2` обработчиках (`initial`-эффект, `reload()`, `committed()`). Внешних абстракций, новых состояний/сторов и стороннего рефакторинга не добавлялось.

### 6.3. Фактические проверки R2 (`FRESH R2 PASS` vs `R1 BASELINE` vs `NOT RUN`)

| Проверка | Статус | Точные факты |
|---|---|---|
| Целевой Vitest (`tests/hb031-obligations-tabs-ui.test.tsx`, `tests/hb020-ui.test.tsx`, `tests/hb030-month-start-ui.test.tsx`, `tests/architecture.test.ts`) | **FRESH R2 PASS** | `4/4` файлов, **`49/49`** тестов (`hb031`: `12/12` вкл. `R2-M1/M2/M3`, `hb020`: `17/17`, `hb030`: `19/19`, `architecture`: `1/1`; `36.40s`, `0` ошибок) |
| ESLint (`eslint --max-warnings=0` по `3` файлам R2) | **FRESH R2 PASS** | `exit 0` (`template-views.tsx`, `template-screen.tsx`, `hb031-obligations-tabs-ui.test.tsx`) |
| `scripts/codex-quality/lint.cjs` (`checkChanges` по `3` файлам R2) | **FRESH R2 PASS** | `status: "PASS"`, `files: 3`, `findings: []` |
| TypeScript (`tsc --noEmit` по всему дереву R2 без `tmp/`) | **FRESH R2 PASS** | `exit 0` (`0` ошибок) |
| `git diff --check` | **FRESH R2 PASS** | `exit 0` |
| `python scripts/check_agent_docs.py` | **FRESH R2 PASS** | `Bootstrap documentation OK: 22 core files, 10 Codex skills, architecture JSON.` |
| Полные R1 прогоны (`unit` 75/75, `PG18` 18/18, `TZ=LA` 16/16, `DB17`, `migrations` ×2, `next build`, `Finance Gate`, `E-01`..`E-12`, браузерный `HB31-S07`, D62 `8/8`, `codex-quality-hooks` `28/28`) | **R1 BASELINE EVIDENCE (не перезапускались в R2)** | Пройдены в R1 (см. §3–§4); не затронуты изменениями домена/БД/схемы/маршрутов/верстки. Полный прогон обязателен на этапе публикации/PR |
| Hosted GitHub Actions CI (`ci.yml`, `docs-check.yml`) и `4` декартовых D62-комбинации | **NOT RUN** | До отдельной авторизации публикации ветки и PR |

---

## 7. Финальная целевая коррекция R3 (`M2.1`, `M2.2`, `L2`)

После независимого ревью R2 (`tmp/hb-031-implementation-review-r2-20261208.zip`, SHA-256 `9138e7cfc96c36e79d5c62e29c78ff4b2f063f83e61c690d3441c7de19256a87`) были проверены и минимально устранены 3 оставшихся замечания (`2` файла кода + `1` файл тестов + настоящий отчёт; `docs/TASKS.md` и `tests/finance/coverage.json` не изменялись).

### 7.1. Вердикты и исправления по замечаниям `M2.1`, `M2.2`, `L2`

1. **`M2.1` — `AGREED` (отмена формы шаблона скрывала активную ошибку загрузки и кнопку `Повторить`):**
   - *Воспроизведение по коду:* `handleCancelForm()` (`src/features/recurring/template-screen.tsx`) безусловно вызывал `setError('')`. Если во время открытой формы приходила ошибка загрузки (`loadFailed = true`, `isSeedFresh = false`), нажатие «Отмена» обнуляло `error`, одновременно скрывая `<Alert role="alert">` и кнопку восстановления `showRecoveryRetry` (`Boolean(error && !unknown && !review && !isSeedFresh)`), оставляя кнопки шаблонов отключёнными без восстановления.
   - *Исправление:* в `handleCancelForm()` очистка ошибки ограничена условием `if (isSeedFresh) { setError(''); }` — локальная ошибка валидации формы по-прежнему сбрасывается при свежем `seed`, а активная ошибка загрузки и кнопка «Повторить» сохраняются до успешного восстановления.
   - *Регрессия:* `HB31-S05 R3-M2.1` в `tests/hb031-obligations-tabs-ui.test.tsx` (**FRESH R3 PASS**).

2. **`M2.2` — `AGREED` (более новый входящий снимок `initial` ревизии 7 мог быть отброшен после завершения отложенной загрузки ревизии 6):**
   - *Воспроизведение по коду:* `reload()` и `committed()` (`src/features/recurring/template-screen.tsx`) после `await actions.load(...)` безусловно присваивали `lastInitialRef.current = latestInitialRef.current`. Если во время `busy === true` поступал новый проп `initial` ревизии `7`, а отложенный `actions.load(...)` затем возвращал ревизию `6`, `lastInitialRef.current` помечал `initial` ревизии `7` как уже обработанный, и эффект после снятия `busy` его игнорировал.
   - *Исправление:* перед `await actions.load(...)` в `reload()` и `committed()` фиксируется `const initialAtStart = latestInitialRef.current`; после получения приемлемого ответа `lastInitialRef.current` обновляется только при `latestInitialRef.current === initialAtStart || !latestInitialRef.current.ok`. Новый успешный входящий снимок (`rev 7`) остаётся необработанным и сразу применяется эффектом (`7n > 6n`) после снятия `busy`, тогда как устаревший `rev 5` безопасно отклоняется (`5n > 6n === false`), а старая/параллельная ошибка `initial` не перезаписывает только что загруженный свежий снимок.
   - *Регрессия:* `HB31-S02 R3-M2.2` в `tests/hb031-obligations-tabs-ui.test.tsx` (**FRESH R3 PASS**, покрывает обе ветки: отложенный `reload()` и отложенный post-commit `actions.load` в `committed()` с сохранением `saved` и `confirmedRevision`).

3. **`L2` — `AGREED` (длинный невалидный ввод суммы в свёрнутой карточке вызывал горизонтальное переполнение на мобильном экране):**
   - *Воспроизведение по коду:* `src/features/recurring/template-views.tsx` рендерил `displayedAmount.text` с `whiteSpace: 'nowrap'` без ограничения ширины в `auto`-колонке сетки.
   - *Исправление:* контейнеру суммы добавлены `minWidth: 0, maxWidth: '100%'`, а для невалидного состояния (`!displayedAmount.valid`) — стандартное усечение MUI/CSS (`maxWidth: { xs: '10ch', sm: '16ch' }, overflow: 'hidden', textOverflow: 'ellipsis'`). Валидные суммы (`displayedAmount.valid === true`) не усекаются, исходная строка в `amounts[offer.id]` сохраняется дословно при повторном открытии поля редактирования.
   - *Регрессия и целевая мобильная проверка:* `HB31-S04 R3-L2` в `tests/hb031-obligations-tabs-ui.test.tsx` (**FRESH R3 PASS**) + целевая браузерная проверка в Chromium на `320×640` (`ru/light`, `/obligations?tab=to-add`, ввод `'999999999999999999999999999999abcde'` → сворачивание → `overflowX: 0`, `cardOverflowX: 0`, `cardRight: 304 <= 320`, `pencilRight: 293 <= 320`, `44×44`, `overflow: hidden` + `text-overflow: ellipsis`, повторное открытие сохраняет исходный ввод дословно, валидный ввод `50` → `50,00 €` без усечения; артефакты `evidence/r3-l2-summary.json` и `screenshots/l2-long-invalid-320x640.png`).

### 7.2. Фактические проверки R3 (`FRESH R3 PASS` vs `R1/R2 BASELINE` vs `NOT RUN`)

| Проверка | Статус | Точные факты |
|---|---|---|
| Целевой Vitest (`4` файла) | **FRESH R3 PASS** | `4/4` файлов, **`52/52`** тестов (`hb031`: `15/15` вкл. `R3-M2.1`/`R3-M2.2`/`R3-L2`, `hb020`: `17/17`, `hb030`: `19/19`, `architecture`: `1/1`; `40.75s`, `0` ошибок) |
| ESLint (`eslint --max-warnings=0` по `3` файлам R3) | **FRESH R3 PASS** | `exit 0` (`template-views.tsx`, `template-screen.tsx`, `hb031-obligations-tabs-ui.test.tsx`) |
| `scripts/codex-quality/lint.cjs` (`checkChanges` по `3` файлам R3) | **FRESH R3 PASS** | `status: "PASS"`, `files: 3`, `findings: []` |
| TypeScript (`tsc --noEmit` по дереву R3 без `tmp/`) | **FRESH R3 PASS** | `exit 0` (`0` ошибок) |
| `git diff --check` | **FRESH R3 PASS** | `exit 0` |
| `python scripts/check_agent_docs.py` | **FRESH R3 PASS** | `Bootstrap documentation OK: 22 core files, 10 Codex skills, architecture JSON.` |
| Целевая мобильная проверка `L2` (`320×640`, Chromium, изолированный Docker) | **FRESH R3 PASS** | `status: "PASS"`, `overflowX: 0`, `cardOverflowX: 0`, `cardRight: 304`, `pencilRight: 293` (`44×44`), `reopenedPreserved: true`, `validClipped: false`, `consoleErrors: []`; скриншот `screenshots/l2-long-invalid-320x640.png` |
| Историческая база R1/R2 (`unit` 75/75, `PG18` 18/18, `TZ=LA` 16/16, `DB17`, `migrations` ×2, `Finance Gate`, `E-01`..`E-12`, `HB31-S07`, D62 `8/8`, `codex-quality-hooks` `28/28`) | **R1/R2 BASELINE EVIDENCE (не перезапускались в R3)** | Не затронуты правками R3 (без изменений домена/БД/схемы/маршрутов/i18n). Полный релизный прогон выполняется на этапе публикации/PR |
| Hosted GitHub Actions CI (`ci.yml`, `docs-check.yml`) и `4` невыполненные декартовые D62-комбинации | **NOT RUN** | До отдельной авторизации публикации ветки и PR |

---

## 8. Релизные гейты после заморозки документации (2026-12-09)

- **Одобрение владельца:** реализация R3 принята `2026-12-09` (`APPROVED — Critical 0 / High 0 / Medium 0 / Low 0`, SHA-256 `65d46490306004acc9d389bb68839bb0aa64e685374d9205a1b28bf3fd9ebef6`).
- **Ожидающие выполнения на момент фиксации документации (`PENDING`, результаты фиксируются в PR, Issue `#41` и финальном релизном отчёте без пост-merge правок данного файла):**
  1. Обязательные финальные браузерные прогоны в изолированном Docker: `node --import tsx scripts/e2e/run.ts --auth`, `node --import tsx scripts/e2e/finance-run.ts --verify`, `node --import tsx scripts/e2e/recurring-run.ts --verify`.
  2. Hosted GitHub Actions (`CI` — полный `lint`, `typecheck`, `TZ=UTC` `vitest`, `next build`, миграции ×2, `PG18` integration + `DB17`, `TZ=America/Los_Angeles`, `Finance Gate`; `docs-check`) на точном PR HEAD и после squash merge на `main` SHA.
  3. Проверка существующего деплоя Vercel (Git-интеграция, source commit, статус, production alias и неразрушающие smoke-проверки границы аутентификации).
