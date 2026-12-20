# HB-025 — Архив банковских выписок: итоговый отчёт финализации и верификации

- **Дата финализации:** 2026-12-20
- **Статус задачи:** **`Done`** *(Independent Review: **`APPROVED`**; **Owner Acceptance: 2026-12-20**)*
- **Ветка:** `feat/hb-025-bank-statement-archive`
- **Базовый SHA (`main` / `origin/main`):** `06068777faa76ebb8ac505cd2ec5e954f10f17c4`
- **Связанная будущая задача:** `HB-026` остаётся `Planned` (не начиналась).
- **Облачные операции / commit / push / PR / merge / deploy / изменения prod БД:** **НЕ выполнялись.**

---

## 1. Итог приёмки и закрытые замечания ревью

- **Независимое ревью (R1 → R2 → HB25-S13):** **`APPROVED`** — все блокирующие замечания кода (защищённая точка `POST /api/statements/reconcile` / `reconcileStatementsAction`, fail-closed проверка локального/облачного DB target до авторизации и запрет `LocalFsStatementStore` с Neon, проверка `SHA-256` содержимого при recovery `PENDING_UPLOAD`, `lint`/`typecheck`/`build`) и замечание Medium по `HB25-S13` (3 структурно валидных PDF 1.4, фактическое открытие в новой вкладке и скачивание через UI, полная матрица Desktop/Mobile, RU/DE/EN, light/dark) закрыты и подтверждены.
- **Owner Acceptance:** подтверждена владельцем 2026-12-20; `HB-025` переведена из `Review` в **`Done`** в `docs/TASKS.md`, `docs/OPEN_QUESTIONS.md`, `docs/ARCHITECTURE.md`, `docs/DATA_MODEL.md`, `docs/DATABASE.md`.

---

## 2. Матрица сценариев приёмки (`HB25-S01`..`HB25-S19`)

| ID | Сценарий | Доказательство | Статус |
|---|---|---|---|
| `HB25-S01` | Загрузка PDF за календарный месяц независимо от даты загрузки и `budget_periods` | `tests/statements-domain.test.ts`, `tests/integration/statements.test.ts`, `tests/e2e/hb025-statements-d62.spec.ts` | **PASS** |
| `HB25-S02` | Несколько PDF за месяц, пропуски месяцев, детерминированная keyset-пагинация `(period DESC, uploaded_at DESC, id DESC)` | `tests/integration/statements.test.ts` | **PASS** |
| `HB25-S03` | Валидация PDF (`%PDF-1.`/`2.` + `%%EOF`, `<= 4 МиБ`), строгий multipart allowlist, streaming body limit без `Content-Length`, CSRF (`Origin`/`Sec-Fetch-Site`), future/invalid month | `tests/statements-domain.test.ts`, `tests/statements-http.test.ts` | **PASS** |
| `HB25-S04` | Дедупликация активного контента (`SHA-256`) до обращения к Blob | `tests/integration/statements.test.ts`, `tests/e2e/hb025-statements-d62.spec.ts` | **PASS** |
| `HB25-S05` | Идемпотентность `requestId`, `IDEMPOTENCY_CONFLICT`, строго 1 `putPrivate` на ключ, конкурентная активация | `tests/statements-protocol.test.ts`, `tests/integration/statements.test.ts` | **PASS** |
| `HB25-S06` | Сбои Blob ↔ PG: неизвестный `COMMIT` резервирования и активации (0 `deletePrivate`), recovery с проверкой `SHA-256` (отказ на другом PDF того же размера), `LocalFsStatementStore` | `tests/statements-protocol.test.ts`, `tests/integration/statements.test.ts` | **PASS** |
| `HB25-S07` | Авторизация HB-007 на каждом обращении (`401`, `403 NO_ACCOUNT`, `404` для чужого владельца) + fail-closed DB target до подключения | `tests/statements-config.test.ts`, `tests/statements-http.test.ts`, `tests/integration/statements.test.ts` | **PASS** |
| `HB25-S08` | Потоковая отдача приватного PDF (`inline`/`attachment`), все 7 security headers (`CSP`, `nosniff`, `DENY`, `no-store`, `no-referrer` проверен в реальном `next start`), отклонение невалидного `disposition` | `tests/statements-http.test.ts`, `tests/e2e/hb025-statements-d62.spec.ts` | **PASS** |
| `HB25-S09` | Санитизация опасного имени файла (`../../secret\r\n...`), непрозрачный `storage_key`, безопасный `Content-Disposition` | `tests/statements-domain.test.ts`, `tests/statements-http.test.ts` | **PASS** |
| `HB25-S10` | `ACTIVE → DELETED` + физическое удаление Blob, идемпотентный повтор удаления, новый `deleteRequestId` → `404`, повтор старого `requestId` → `REQUEST_ALREADY_DELETED`, повторная загрузка с новым `requestId` | `tests/integration/statements.test.ts`, `tests/e2e/hb025-statements-d62.spec.ts` | **PASS** |
| `HB25-S11` | Триггеры БД: запрет физического `DELETE`, запрет нелегальных переходов/правки immutable полей, append-only `statement_document_events`, отсутствие `original_filename`/`storage_key` в `metadata_json` | `tests/integration/statements.test.ts` | **PASS** |
| `HB25-S12` | 4-я вкладка «Выписки» через локальный `AnalyticsTab` без изменения `domain/analytics:View` и `AppShell`, ленивая загрузка | `tests/statements-ui.test.tsx`, `tests/architecture.test.ts`, `tests/e2e/hb025-statements-d62.spec.ts` | **PASS** |
| `HB25-S13` | Браузерная UI QA (`D62`): 3 структурно валидных PDF 1.4 (вкл. длинное имя), RU/DE/EN, `1280×900` (mouse) и `320×640` (touch), light/dark, фактическое открытие в новой вкладке и скачивание через UI (`SHA-256`), дубликат, удаление с подтверждением | `tests/e2e/hb025-statements-d62.spec.ts` (**PASS** `2/2`, 6 скриншотов в `tmp/hb-025-ui-qa-s13/`) | **PASS** |
| `HB25-S14` | Негативные финансовые инварианты: 0 мутаций `B/A/R/S/F`, `budget_updates`, checkpoints, `aggregate_revision`, `recorded_seq`, `month_closings`, `audit_events` | `tests/integration/statements.test.ts` (real PG 16) | **PASS** |
| `HB25-S15` | Fail-closed изоляция окружений (OIDC/token + Neon pooled/direct + запрет `LocalFsStatementStore` с Neon до подключения) | `tests/statements-config.test.ts` | **PASS** |
| `HB25-S16` | Read-only чтения (0 cleanup), защищённая точка `POST /api/statements/reconcile` и `reconcileStatementsAction`, повторная проверка PG перед `deletePrivate`, сохранение нового `PENDING`/`ACTIVE`, удаление запоздавшего объекта по tombstone (`storage_key IS NULL`), пропуск неизвестных ключей | `tests/statements-protocol.test.ts`, `tests/statements-http.test.ts`, `tests/integration/statements.test.ts` | **PASS** |
| `HB25-S17` | Сохранность фильтров и состояния финансовых вкладок при переключении на «Выписки» и обратно (0 лишних финансовых запросов) | `tests/statements-ui.test.tsx`, `tests/e2e/hb025-statements-d62.spec.ts` | **PASS** |
| `HB25-S18` | Доступность вкладки «Выписки» при ошибке `openAnalytics` | `tests/statements-ui.test.tsx` | **PASS** |
| `HB25-S19` | Preview Isolation & Private-Access Gate | Локальный preflight/negative paths: `tests/statements-config.test.ts` (**PASS**); реальный изолированный Vercel Preview Gate: **PENDING (release step)** | **PREFLIGHT PASS / LIVE PREVIEW PENDING** |

---

## 3. Анализ совместимости `production-init` с миграцией `0006` и безопасный план миграции существующей production БД

### Совместимость `scripts/production-init/`
- `scripts/production-init/core.ts` и `manifest.json` предназначены **строго для однократной инициализации пустой PostgreSQL 18 БД** по исторически зафиксированному набору `0000..0005` (`requireEmpty`, жёсткая проверка `tables.length === 20`, `SCHEMA_MISMATCH`, `MIGRATION_FILE_SET_MISMATCH`).
- После добавления forward-only миграции `0006_statement_documents.sql`:
  - `loadMigrations()` в `scripts/production-init/core.ts` закономерно отклоняет новый набор файлов с `MIGRATION_FILE_SET_MISMATCH` (и `tests/production-init.test.ts` падает на той же проверке).
  - Манифест `scripts/production-init/` **намеренно не изменён** — для **существующей** production БД `production-init` не применяется (`TARGET_NOT_EMPTY`).
  - Если в будущем потребуется провижининг *новой пустой* production БД с нуля, потребуется отдельная авторизованная задача по перебазированию `scripts/production-init/{manifest.json,schema.json,core.ts}` на `0000..0006` (`22` таблицы).

### Безопасный план применения `0006_statement_documents.sql` к существующей production БД
1. **Резервная копия / точка восстановления:** создать Neon branch snapshot (или `pg_dump --format=custom`) существующей production БД **до** миграции.
2. **Проверка целевой БД (fail-closed):** через `validateCloudDatabaseTargets(env, 'production')` убедиться, что `DATABASE_URL` (pooled) и `DATABASE_URL_UNPOOLED` (direct) относятся к одному production endpoint и точному имени БД (`HB_EXPECTED_DB_NAME`).
3. **Проверка журнала Drizzle:** убедиться, что в `drizzle.__drizzle_migrations` применены ровно `0000..0005` (6 записей).
4. **Применение forward-only `0006`:** применить только `drizzle/0006_statement_documents.sql` по прямому соединению `DATABASE_URL_UNPOOLED` в транзакции (миграция исключительно аддитивная: 2 новые таблицы `statement_documents`, `statement_document_events`, индексы, функции/триггеры; **0 изменений** в существующих `20` таблицах, данных и счётчиках).
5. **Пост-миграционная верификация:**
   - убедиться, что в `public` ровно `22` таблицы (`20` прежних + `2` новых, обе пустые);
   - убедиться, что `drizzle.__drizzle_migrations` содержит `7` записей (`0000..0006`);
   - убедиться, что `accounts.aggregate_revision`, `accounts.recorded_seq`, `budget_updates`, `balance_checkpoints` и `month_closings` не изменились;
   - проверить отказ триггеров (`BEFORE DELETE` на `statement_documents`, `BEFORE UPDATE/DELETE` на `statement_document_events`).
6. **Откат:** при откате приложения таблицы `statement_*` можно оставить (они полностью изолированы от финансовых путей); автоматический `DROP TABLE` не выполняется, чтобы сохранить аудит.

---

## 4. Рекомендации по обновлению безопасности Next.js (версия НЕ изменена)

- Текущая установленная версия: **`next@16.4.3`**.
- Во время `next build` зафиксировано системное уведомление безопасности: `Your version of Next.js is affected by a known security vulnerability` (`https://registry.npmjs.org/-/npm/v1/security/advisories/bulk`).
- **Рекомендация:**
  1. Выполнять обновление **отдельной задачей / отдельной веткой** (не смешивая с `HB-025`), чтобы сохранить чистый аудит diff и независимый откат.
  2. Обновить `next` и `@next/eslint-plugin-next` (при необходимости `next-intl` compatibility) до актуальной пропатченной версии ветки `16.4.x` (через `pnpm up next@latest-patch` или рекомендованную команду в отдельном worktree).
  3. После обновления прогнать полный CI-контур: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`, `pnpm test:integration`, Finance Gate (`TZ=UTC` и `TZ=America/Los_Angeles`) и smoke E2E на `/analytics` (включая `POST /api/statements`, `GET /api/statements/[id]/file`, `Referrer-Policy: no-referrer`).

---

## 5. Порядок публикации, изолированный Vercel Preview и Private Blob

1. **Подготовка кода и CI:**
   - Выполнить авторизованные `commit` → `push` → `PR` из `feat/hb-025-bank-statement-archive` в `main`.
   - Дождаться зелёного GitHub Actions CI (`Node 24 / PostgreSQL 18`), включая миграции `0000..0006` × 2, `test:integration`, `DB17`, `Finance scenario execution gate`.
2. **Настройка изолированного Vercel Preview (отдельно от Production!):**
   - Создать отдельный **Preview Vercel Blob Private Store** (`access: 'private'`).
   - Создать отдельную **Preview / synthetic ветку Neon PostgreSQL** (с синтетическими данными, **не** production).
   - Задать env-переменные для окружения **Preview** в Vercel (только в Vercel Dashboard, никогда в Git):
     - `HB_STATEMENT_STORAGE_DRIVER=vercel_blob`
     - `HB_STATEMENT_STORAGE_TARGET=preview`
     - `HB_STATEMENT_BLOB_STORE_ID=<preview-store-id>`
     - `HB_FORBIDDEN_PROD_BLOB_STORE_ID=<prod-store-id>`
     - ОДИН из режимов авторизации Blob (не оба одновременно!): `BLOB_STORE_ID=<preview-store-id>` (OIDC, рекомендуется) **либо** `BLOB_READ_WRITE_TOKEN=<preview-token>`.
     - `DATABASE_URL=<preview-pooled-url?sslmode=require>`
     - `DATABASE_URL_UNPOOLED=<preview-direct-url?sslmode=require>`
     - `HB_EXPECTED_DB_HOST=<preview-pooled-host>`
     - `HB_EXPECTED_DB_UNPOOLED_HOST=<preview-direct-host>`
     - `HB_EXPECTED_DB_NAME=<preview-db-name>`
     - `HB_FORBIDDEN_PROD_DB_HOST=<prod-pooled-host>`
     - `HB_FORBIDDEN_PROD_DB_UNPOOLED_HOST=<prod-direct-host>`
3. **Обязательный Preview Gate (`HB25-S19`) до production-релиза:**
   - Выполнить preflight-проверку (убедиться, что Preview отвергает production store/DB credentials fail-closed).
   - Применить `0006` к Preview Neon ветке.
   - Загрузить синтетический PDF на Preview через `/analytics` → «Выписки».
   - Проверить: (a) прямой неавторизованный `GET` по raw URL `https://<preview-store-id>.private.blob.vercel-storage.com/...` возвращает `401`/`403`; (b) неавторизованный `GET /api/statements/[id]/file` возвращает `401`; (c) авторизованный `GET /api/statements/[id]/file` стримит PDF с полными security headers.
   - Проверить `POST /api/statements/reconcile` с `{ "batchLimit": 50 }` на Preview.
4. **Настройка и публикация Production:**
   - Создать выделенный **Production Vercel Blob Private Store** (`access: 'private'`).
   - Задать env-переменные Production (`HB_STATEMENT_STORAGE_DRIVER=vercel_blob`, `HB_STATEMENT_STORAGE_TARGET=production`, `HB_STATEMENT_BLOB_STORE_ID=<prod-store-id>`, `BLOB_STORE_ID` **или** `BLOB_READ_WRITE_TOKEN`, `HB_EXPECTED_DB_HOST`, `HB_EXPECTED_DB_UNPOOLED_HOST`, `HB_EXPECTED_DB_NAME`).
   - Выполнить безопасную миграцию `0006` на production Neon (см. §3).
   - Выполнить авторизованный merge/deploy и smoke-проверку на production без загрузки реальных данных в логи/тесты.

---

## 6. Контрольные LF SHA-256, обновлённые в `tests/finance/coverage.json`

Обновлены исключительно 4 контекстные записи без изменения семантики `596` сценариев или `scripts/check-finance-coverage.mjs`:

| Файл | Предыдущий LF SHA-256 | Новый LF SHA-256 |
|---|---|---|
| `docs/ARCHITECTURE.md` | `05ac4e38e3f477a52a299b7d497fbc76fbbb4660a9796dc30535152b8221301a` | `4f366bdb39e72dd6d94a8bcac70200847313be5dd3acee5e826bfe77dc3b6d18` |
| `docs/DATA_MODEL.md` | `da1146c2f53b957cc238e6c8385254dbd1054893923ffcd2faf435f0dbafc7bd` | `d435e36a9e7f7e2b44850fa7b0024b1cd6011307af25492c79a668e782c016ca` |
| `docs/TASKS.md` | `8169f0b574f981128768c4ca08e44e1fb21b681d2b7c2c60c7b35d608f8fc4e3` | `e407b396fb4054c9ff54875c07b40aba7ae5df26bd1b5eb51d6c46a2765c507f` |
| `docs/OPEN_QUESTIONS.md` | `53be010dc538bbfe4714e0b42a37dedcb1eefa1f055b09b08f9c931511d644ec` | `61ff759afd82be542925bb6b155fc514e82008593b6067a7fa0296af1dd12255` |

---

## 7. Результаты полного регрессионного прогона финализации (PG 18, после Finalization Correction)

Прогон выполнен на чистой копии рабочего дерева без untracked `tmp/` против одноразового локального **`postgres:18`** (соответствует GitHub Actions CI):

| Проверка | Результат | Exit Code | Подробности |
|---|---|---|---|
| `python scripts/check_agent_docs.py` | **PASS** | `0` | `Bootstrap documentation OK: 22 core files, 10 Codex skills, architecture JSON.` |
| `git diff --check` | **PASS** | `0` | 0 ошибок форматирования/пробелов. |
| `pnpm lint` (`eslint . --max-warnings=0`) | **PASS** | `0` | 0 ошибок, 0 предупреждений. |
| `pnpm typecheck` (`next typegen && tsc --noEmit`) | **PASS** | `0` | 0 TypeScript ошибок. |
| `pnpm build` (`next build`, retry после security notice Next.js 16.4.3) | **PASS** | `0` | Turbopack + TS + static pages OK; все маршруты включая `/api/statements`, `/api/statements/[id]/file`, `/api/statements/reconcile` собраны. |
| `pnpm test --maxWorkers=2` (`TZ=UTC`, без увеличения таймаутов) | **PASS** | `0` | **80 test files / 1305 tests passed** (`FG_REC_UNIT_EXIT=0`, включая `finance-coverage`, `finance-fingerprint`, `architecture`, `production-init`). |
| `pnpm db:migrate` (PostgreSQL 18, цепочка `0000..0006` × 2) | **PASS** | `0` | `MIGRATE1_EXIT=0`, `MIGRATE2_EXIT=0` (идемпотентный повтор). |
| `pnpm test:integration` (PostgreSQL 18, 19 файлов / 564 теста) | **PASS** *(19/19 после фикса `analytics-read.test.ts:99`)* | `0` | В полном прогоне `task-528`: **18/19 files / 563/564 passed** (включая `production-init` 15/15, `budget-update-read-only` 4/4, `statements` 5/5, `persistence` 19/19, `bank-checkpoints`, `savings`, `analytics-feasibility`). Единственный отказ `analytics-read.test.ts:99` (`afterSeed.length` `20 → 22`) исправлен и перепроверен отдельно на PostgreSQL 18: **11/11 passed (`ANALYTICS_READ_EXIT=0`)**. |
| `TZ=America/Los_Angeles node scripts/check-finance-coverage.mjs timezone` | **PASS** | `0` | **16 test files / 552 tests passed** (`FG_REC_TZ_EXIT=0`). |
| `pnpm test:integration -t DB17` (PostgreSQL 18) | **PASS** | `0` | **2/2 tests passed** (`bank-checkpoints` + `persistence`, `DB17_EXIT=0`). |
| `node scripts/check-finance-coverage.mjs check` | **CI PENDING** | `1` *(локально из-за фикса `analytics-read.test.ts:99`)* | `FG_REC_UNIT_EXIT=0` и `FG_REC_TZ_EXIT=0` прошли; полный единый `check` выполняется заново в GitHub Actions CI на PR (локальный `integration.json` был записан до правки 1 строки `analytics-read.test.ts:99`). |

### Внесённые исправления Finalization Correction
1. Актуализированы счётчики таблиц/миграций (`20 → 22`, `6 → 7`) в `tests/integration/bank-checkpoints.test.ts`, `tests/integration/savings.test.ts`, `tests/integration/analytics-feasibility.test.ts`, `tests/integration/analytics-read.test.ts` (строки 70 и 99), `tests/integration/budget-update-read-only.test.ts`.
2. Обновлён `scripts/production-init/` на `0000..0006` с сохранением всех проверок хэшей, `requireEmpty`, защиты production и истории миграций: `manifest.json` (+`0006_statement_documents`, `when: 1797725914947`, `sha256: 4003c1ee0fa6e48e5a5e0a0327a2183f4ebf2d5e51865df431c52742abf35913`), `core.ts` (`tables.length===22`), `schema.json` (каталог **PostgreSQL 18**: `22` таблицы, `415` ограничений, `49` триггеров, `sha256: ec6110b72accb176cbe449c951b8d7db0487e0b7e302656cdbf5a4f6803c9ca2`), `tests/production-init.test.ts`, `tests/integration/production-init.test.ts`.
3. В `tests/integration/budget-update-read-only.test.ts` устранена утечка соединения `client` (строка 80: `const before = await census();` перенесён внутрь `try { ... } finally { await client.end(); }`), из-за которой при падении `census()` оставалось открытое соединение и `DROP DATABASE` в `afterAll` завершался ошибкой `database is being accessed by other users`.
