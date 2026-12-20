# HB-025 — Архив банковских выписок: технический и UX-план (R3)

- **Статус:** **R3 APPROVED + Implementation Authorized (P1–P3)** (по итогам независимого ревью ChatGPT R3 с тремя обязательными уточнениями A/B/C от 2026-12-20; все решения `Q-HB25-01`..`Q-HB25-06` сохранены). Авторизация покрывает локальную реализацию этапов P1–P3 и верификацию на синтетических данных; **НЕ является** разрешением на приёмку (`Done`), `commit`, `push`, `PR`, `merge`, `deploy` или облачные операции. `HB-026` не реализуется.
- **Приоритет:** **`P1`** *(повышен с `P2` решением владельца `Q-HB25-01` от 2026-12-20)*.
- **Решения владельца (2026-12-20, все варианты A утверждены):**
  - `Q-HB25-01`: `HB-025` и `HB-026` → `P1`; `HB-024` остаётся `Cancelled`; `HB-027` без изменений.
  - `Q-HB25-02`: **Vercel Blob Private (`access: 'private'`)** для PDF, **Neon PostgreSQL** для метаданных и аудита.
  - `Q-HB25-03`: серверная загрузка PDF через Route Handler с лимитом **`4 МиБ`**.
  - `Q-HB25-04`: несколько разных PDF за календарный месяц; физическое удаление файла из Blob с сохранением исторических метаданных (`status = 'DELETED'`) и append-only аудита.
  - `Q-HB25-05`: авторизованный просмотр в новой вкладке браузера (`Content-Disposition: inline`) без ослабления глобального `X-Frame-Options: DENY`.
  - `Q-HB25-06`: нормативное уточнение определения `B` отложено до планирования `HB-026` и не блокирует `HB-025`.
- **Зависимости:** `M2` (Done), `HB-022` (Done / Owner Accepted), независимое ревью R3 и отдельное разрешение владельца на реализацию.
- **Нормативные источники:** [AGENTS.md](../../AGENTS.md), [GEMINI.md](../../GEMINI.md), [BUSINESS_RULES.md](../BUSINESS_RULES.md) (`BR-01`..`BR-11`), [DECISIONS.md](../DECISIONS.md) (`D36–D45`, `D60–D65`), [ADR0001](../adr/0001-checkpoints-and-allocations.md), [ADR0002](../adr/0002-month-closing-and-corrections.md), [ADR0003](../adr/0003-daily-forecast-and-liquidity.md), [ARCHITECTURE.md](../ARCHITECTURE.md), [architecture.json](../architecture.json), [DATA_MODEL.md](../DATA_MODEL.md), [DATABASE.md](../DATABASE.md), [OPEN_QUESTIONS.md](../OPEN_QUESTIONS.md#hb-025--hb-026--архив-и-аналитика-банковских-выписок-owner-decisions-2026-12-20).
- **Сценарии приёмки:** [hb-025-bank-statement-archive.md](../../tests/scenarios/phase-01/hb-025-bank-statement-archive.md) (`HB25-S01`..`HB25-S19`).
- **Связанная будущая задача:** [Концепция и границы HB-026 (R2)](hb-026-statement-parsing-analytics-concept.md).

---

## 1. Цель и границы (Goals & Non-Goals)

### Цель
Дать владельцу полноценный, безопасный и компактный **приватный архив банковских PDF-выписок** внутри существующего раздела «Аналитика» (`/analytics`):
1. Серверная загрузка PDF-выписок (`<= 4 МиБ`) с явной привязкой к календарному месяцу (`YYYY-MM`), независимо от даты загрузки.
2. Загрузка нескольких разных выписок за любые прошлые месяцы и в произвольном порядке (в т.ч. с пропусками месяцев и задним числом).
3. Приватное хранение бинарных PDF в Vercel Blob Private и метаданных/аудита в Neon PostgreSQL со строгой изоляцией окружений.
4. Авторизованный потоковый просмотр (в новой вкладке) и скачивание PDF.
5. Защита от повторной загрузки одинаковых активных файлов (`SHA-256`) и устойчивая идемпотентность попыток при сбоях БД/Blob.
6. Безопасное физическое удаление бинарного PDF с сохранением исторической строки метаданных (`status = 'DELETED'`) и append-only аудита.
7. Компактная изолированная вкладка «Выписки» (`Statements` / `Kontoauszüge`) в `/analytics` без нового пункта основного меню (`AppShell`) и без расширения финансового доменного `View`, с поддержкой RU/DE/EN, mobile-first (`320×640`) и desktop (`1280×900`), light/dark тем MUI.

### Явные Non-Goals (исключено из HB-025)
- **Никакого парсинга PDF, OCR, внешнего антивирусного сервиса, извлечения транзакций, категоризации, сопоставления с checkpoints или аналитики по операциям** — всё это относится к будущей [HB-026](hb-026-statement-parsing-analytics-concept.md) или сознательно исключено для персонального single-owner архива.
- **Никаких фоновых воркеров, очередей сообщений, таблиц кандидатов операций или пайплайнов парсинга.**
- **Никакого экспорта JSON/CSV** (`HB-024` отменена решением владельца).
- **Никаких изменений финансовых формул, `B/A/R/S/F`, дневного лимита, обязательств, накоплений, закрытых отчётов и Finance Gate.**
- **Никакого PWA, service worker, offline-кэша PDF или публичных URL.**

---

## 2. Финансовые инварианты и определение `B`

### Незыблемые финансовые запреты (`BR-01`..`BR-11`, `ADR0001–0003`)
PDF-выписка — **дополнительный информационный источник**, а не инструмент управления бюджетом. Загрузка, просмотр, скачивание или удаление PDF в `HB-025` (и последующая обработка в `HB-026`) **строго запрещают**:
- автоматическое изменение `B`, `A[p]`, `R[p]`, `S[p]`, `F[p]` или `aggregate_revision` счёта;
- повторное списание расходов;
- создание фиктивных `balance_checkpoints` или изменение `last_bank_observed_date`;
- автоматическое подтверждение/оплату обязательств или изменение резервов/накоплений;
- изменение безопасного дневного лимита (`D36`) или бюджетного ориентира;
- мутацию закрытых отчётов (`month_closings`) или автоматическое создание `v2` / флагов `correction_pending` (архивация PDF в `HB-025` не меняет финансовое состояние `state(H, K)`).

### Определение `B` (`Q-HB25-06` — RESOLVED, отложено до `HB-026`)
- В принятых `BR-01`, `ADR0001`, `ADR0003` остаток `B` описан как остаток на карте, тогда как на практике владелец иногда включает в `B` наличные без отдельного учёта наличных.
- По решению `Q-HB25-06` (вариант A) принятые `BR-01`..`BR-11` и `ADR0001–0003` в `HB-025` **не изменяются**; нормативное уточнение определения `B` (для сопоставления с выпиской) отложено до этапа планирования `HB-026`.

---

## 3. Утверждённое хранилище, лимиты и изоляция окружений (`Q-HB25-02`, `Q-HB25-03`, H2, L1)

### 3.1. Сервисы, лимиты и стоимость (проверено на 2026-12-20; исправлено по L1)

| Сервис | Режим и лимиты | Ориентировочная стоимость сверх бесплатного | Совместимость со стеком (`Next.js 16.4.3`, `Node 22/24`, `Drizzle 0.45.4`) |
|---|---|---|---|
| **Vercel Blob Private Store** *(утверждено `Q-HB25-02`)* | **Hobby (\$0/мес):** 1 ГБ хранения/мес, 10 000 Simple Ops/мес, 2 000 Advanced Ops/мес, 10 ГБ трафика/мес. Приватные URL (`*.private.blob.vercel-storage.com`) отклоняют неавторизованные запросы. **Лимит тела запроса Vercel Functions (L1):** по умолчанию `4.5 МБ` (на Hobby и по умолчанию на Pro); на тарифах **Pro / Enterprise** доступен опциональный повышенный настраиваемый лимит. **Утверждённое ограничение `HB-025` (`Q-HB25-03`) сохраняется на уровне `4 МиБ` (`4 194 304` байт)** на один PDF для совместимости с Hobby и простоты серверной валидации. | Хранение: ~\$0.023/ГБ·мес; Simple Ops: ~\$0.35–0.40 / 1M; Advanced Ops: ~\$4.50–5.00 / 1M; Data Transfer: ~\$0.05/ГБ. | `@vercel/blob` (`>= 2.3`, `access: 'private'` для `put`/`get`/`del`, потоковый `result.stream`, OIDC на Vercel или `BLOB_READ_WRITE_TOKEN`). |
| **Neon PostgreSQL** *(утверждено `Q-HB25-02`)* | **Free:** 1 ГБ хранилища на проект (20 ГБ на аккаунт), 100 CU-hours/мес, autoscale до 2 CU, scale-to-zero 5 мин, 5 ГБ egress/мес. | На Free при превышении 1 ГБ запись блокируется без списания. | Уже внедрённый провайдер (`pg` + `drizzle-orm`); используется только для метаданных и аудита (`< 1 КБ` на выписку), бинарные PDF в БД не хранятся. |

### 3.2. Строгая фактическая изоляция окружений и fail-closed конфигурация (H2, усилено в R3)
По аналогии с существующим механизмом `requireLocalDatabaseTargets` ([DATABASE.md](../DATABASE.md)), **одного совпадения текстовых environment labels недостаточно** — до любых облачных записей или миграций проверяется **фактическая идентичность** целевых ресурсов (Blob Store ID и Neon DB host/database):

1. **Обязательное разделение Production и Preview:**
   - **Production** использует выделенный production Vercel Blob Private Store и production Neon PostgreSQL (`DATABASE_URL` / `DATABASE_URL_UNPOOLED`).
   - **Preview** использует **отдельный** preview Vercel Blob Private Store и **отдельную** preview/synthetic ветку Neon PostgreSQL. Preview-окружению **категорически запрещено** указывать на production Blob Store или production БД — даже если текстовые labels выставлены в `preview`.
   - **Локальная разработка, unit/integration/E2E и GitHub Actions CI** используют **исключительно** изолированный локальный адаптер `LocalFsStatementStore` (или `MemoryStatementStore`) в одноразовой директории вне `public/` и вне Git, локальный одноразовый PostgreSQL (`127.0.0.1`) и только синтетические PDF-фикстуры. Сетевые обращения к Vercel Blob в тестах и CI запрещены.
2. **Fail-closed проверка labels + фактической идентичности ресурсов (до любой облачной записи или миграции):**
   - **Labels окружения:** `HB_STATEMENT_STORAGE_DRIVER` (`vercel_blob` \| `local_fs`) и `HB_STATEMENT_STORAGE_TARGET` (`production` \| `preview` \| `isolated-local`) проверяются на строгое соответствие `VERCEL_ENV` / `NODE_ENV`:
     - `VERCEL_ENV = 'production'` → только `driver = 'vercel_blob'` и `target = 'production'`;
     - `VERCEL_ENV = 'preview'` → только `driver = 'vercel_blob'` и `target = 'preview'`;
     - локальные тесты / CI → только `driver = 'local_fs'` и `target = 'isolated-local'` с одноразовым каталогом `HB_LOCAL_STATEMENT_DIR` вне `public/` и вне корня репозитория.
   - **Фактическая проверка эффективной идентичности Blob Store (до любого вызова `put`/`get`/`del`/`list`, уточнение B):**
     - Проверяется именно тот store, который реально использует SDK `@vercel/blob`: поддерживаются ровно два взаимоисключающих режима аутентификации — **OIDC** (`BLOB_STORE_ID` + runtime OIDC) либо **статический credential** (`BLOB_READ_WRITE_TOKEN`). Одновременное задание конфликтующих механизмов (например, и `BLOB_STORE_ID`, и `BLOB_READ_WRITE_TOKEN` с разными/несогласованными storeId, либо неполная конфигурация) немедленно отклоняется fail-closed **до** любого вызова провайдера.
     - Проверенный target (`authMode`, `storeId`, и для статического режима — явный `token`) явно привязывается к каждому вызову SDK (`put`/`get`/`head`/`del`/`list`); непроверенный fallback запрещён. Для статического токена проверяется строго структурированный storeId без опоры на недокументированные эвристики; при невозможности однозначно определить `actualStoreId` конфигурация отклоняется fail-closed.
     - В `production` и `preview` обязателен несекретный ожидаемый идентификатор `HB_STATEMENT_BLOB_STORE_ID` (`actualStoreId === HB_STATEMENT_BLOB_STORE_ID`). В `preview` дополнительно **обязателен** `HB_FORBIDDEN_PROD_BLOB_STORE_ID`: если `actualStoreId === HB_FORBIDDEN_PROD_BLOB_STORE_ID`, либо `actualStoreId !== HB_STATEMENT_BLOB_STORE_ID`, либо переменная отсутствует — немедленный fail-closed отказ `STORAGE_ENV_MISMATCH` **до** любых облачных операций (0 вызовов провайдера).
     - Дополнительно проверяется, что возвращаемый URL объекта принадлежит приватному хосту (`*.private.blob.vercel-storage.com`), а не публичному (`*.public.blob.vercel-storage.com`).
   - **Фактическая проверка Neon DB target для pooled и direct URL (до любого подключения, миграции `0006` или облачной записи, уточнение C):**
     - Поскольку Neon pooled `DATABASE_URL` (`*-pooler.*`) и direct `DATABASE_URL_UNPOOLED` имеют разные hostname, проверяются **обе строки подключения** и имя БД до открытия соединения или запуска миграции:
       - поддерживаются точные ожидаемые hostname (`HB_EXPECTED_DB_HOST` и опциональный `HB_EXPECTED_DB_UNPOOLED_HOST`) и корректная нормализация идентичности Neon endpoint (сопоставление `-pooler` и прямого endpoint одного и того же узла) + строгое совпадение имени БД (`HB_EXPECTED_DB_NAME`). Обе строки должны принадлежать одной утверждённой цели;
       - в `preview` дополнительно **обязательны** запреты production target (`HB_FORBIDDEN_PROD_DB_HOST`, а при явном задании — и `HB_FORBIDDEN_PROD_DB_UNPOOLED_HOST`), исключающие **как pooled, так и direct** production hostname (с учётом нормализации `-pooler`). Смешанная пара preview/prod, неверная БД или отсутствующие настройки отклоняются fail-closed с `DATABASE_ENV_MISMATCH` **до** подключения;
       - существующие local-only DB guards (`requireLocalDatabaseTargets`) не ослабляются.
   - При любой несогласованной конфигурации адаптер **не откатывается тихо к другому драйверу** и **не логирует** токены, URL или значения env — возвращается только безопасный код ошибки (`STORAGE_UNAVAILABLE` / `STORAGE_ENV_MISMATCH` / `DATABASE_ENV_MISMATCH`).
   - В `.env.example` добавляются **только плейсхолдеры**, без реальных токенов, store ID и URL.
3. **Обязательный предрелизный gate на изолированном Preview (перед production-релизом `HB-025`):**
   - До любых облачных миграций/записей на Preview проходит preflight-проверка фактической идентичности Blob Store ID и Neon DB host/name (включая негативную проверку отказа при подстановке production credentials с preview labels).
   - Затем на изолированном Preview с синтетическими данными проверяется: (a) прямой неавторизованный `GET` по raw URL `https://<preview-store-id>.private.blob.vercel-storage.com/...` возвращает `401`/`403`, (b) авторизованный `GET /api/statements/[id]/file` стримит PDF, а неавторизованный возвращает `401`.
   - На текущем этапе планирования подключения к облачным ресурсам Neon/Vercel не выполняются.

---

## 4. Архитектура, слои и границы импортов (`define-architecture`)

Направление зависимостей [docs/architecture.json](../architecture.json) **не меняется** (`app -> features -> domain -> shared-pure`; `infrastructure -> domain + shared-pure`).

| Слой | Новые/изменяемые модули (план) | Ответственность |
|---|---|---|
| `src/domain/statements/` | `contracts.ts`, `validation.ts`, `ports.ts` | Чистые типы (`StatementDocument`, `StatementDocumentStatus`, `StatementPeriod`, `StatementId`, `StatementCursor`), валидация `statementPeriod` (`YYYY-MM`, `<= currentBerlinMonth`), санитизация имени файла, базовый форматный фильтр PDF (`%PDF-1.`/`%PDF-2.` + `%%EOF`, `1..4_194_304` байт), валидация `SHA-256`, `requestId`, `deleteRequestId` и курсора пагинации; порты `StatementRepository` и `StatementBlobStore`. Без React/Next/MUI/Drizzle/`@vercel/blob`. |
| `src/infrastructure/db/` | `schema.ts`, `drizzle/0006_statement_documents.sql`, `statement-repository.ts` | Drizzle-схема и репозиторий `statement_documents` + `statement_document_events` с составными FK, триггерами переходов статусов, детерминированной keyset-пагинацией и изоляцией от `budget_updates`/`recorded_seq`. |
| `src/infrastructure/statements/` | `config.ts`, `vercel-blob-store.ts`, `local-statement-store.ts` | Fail-closed валидатор конфигурации (H2), реализация `StatementBlobStore` на `@vercel/blob` (`access: 'private'`) и изолированный локальный адаптер для тестов/dev. |
| `src/features/statements/` | `use-cases.ts`, `statements-tab.tsx`, `presentation.ts` | Прикладные сценарии (`listStatements`, `uploadStatement`, `openStatementFile`, `deleteStatement`, явная сервисная `cleanupOrphanStatementBlobs`) и компактный React/MUI UI вкладки «Выписки». |
| `src/app/` | `analytics/page.tsx`, `analytics/statements-actions.ts`, `api/statements/route.ts`, `api/statements/[id]/file/route.ts`, `statements-boundary.ts` | Композиция `HB-007` авторизации (`resolveDashboardAccount` + `requireOwnedAccount`), Route Handlers для загрузки (`POST /api/statements`) и потоковой отдачи (`GET /api/statements/[id]/file`), Server Actions для списка и удаления. |

> [!IMPORTANT]
> При реализации потребуется добавить `@vercel/blob` в разрешённый список внешних импортов слоя `infrastructure` (и обновить `docs/architecture.json` вместе с `tests/architecture.test.ts` при необходимости). В данном planning-этапе `docs/architecture.json` не изменяется.

---

## 5. Минимальная схема данных, целостность и идемпотентность (M2)

Схема остаётся **минимально необходимой для `HB-025`** (без таблиц парсинга, OCR, категорий и кандидатов операций) и полностью **совместимой с будущей `HB-026`**.

### 5.1. Таблица `statement_documents` (forward-only миграция `0006`)

| Колонка | Тип PostgreSQL | Ограничения / назначение |
|---|---|---|
| `id` | `uuid` PK | Непрозрачный UUIDv4. Вместе с `UNIQUE (owner_user_id, account_id, id)` служит целью составных FK для `statement_document_events` и будущих таблиц `HB-026`. |
| `owner_user_id` | `uuid` NOT NULL | Составной FK `(owner_user_id, account_id) -> accounts(owner_user_id, id) ON DELETE RESTRICT`. |
| `account_id` | `uuid` NOT NULL | Привязка к счёту владельца. |
| `statement_period` | `varchar(7)` NOT NULL | Календарный месяц выписки `YYYY-MM` (`CHECK` на валидный месяц `01..12`, независим от `budget_periods` и даты загрузки). |
| `status` | `varchar(24)` NOT NULL | Строго: `PENDING_UPLOAD` \| `ACTIVE` \| `FAILED_UPLOAD` \| `DELETED`. |
| `original_filename` | `varchar(255)` NOT NULL | Санитизированное отображаемое имя (только UI и `Content-Disposition`; никогда не путь Blob). |
| `mime_type` | `varchar(64)` NOT NULL | `CHECK (mime_type = 'application/pdf')`. |
| `byte_size` | `integer` NOT NULL | `CHECK (byte_size > 0 AND byte_size <= 4194304)`. |
| `sha256_hex` | `char(64)` NOT NULL | Нижний регистр hex SHA-256 (`CHECK (sha256_hex ~ '^[0-9a-f]{64}$')`). |
| `storage_provider` | `varchar(32)` NOT NULL | `'vercel_blob'` \| `'local_fs'`. |
| `storage_key` | `text` NULL | Детерминированный серверный ключ `statements/<account_id>/<id>.pdf`. Непустой для `PENDING_UPLOAD` и `ACTIVE`; может обнуляться (`NULL`) только после подтверждённого физического удаления объекта (`blob_deleted_at IS NOT NULL`). |
| `request_id` | `uuid` NOT NULL | Стабильный идемпотентный ключ попытки загрузки. |
| `delete_request_id` | `uuid` NULL | Стабильный идемпотентный ключ операции удаления (`NULL` пока не `DELETED`; `NOT NULL` при `status = 'DELETED'`). |
| `created_at` | `timestamptz` NOT NULL | UTC-время создания попытки (`PENDING_UPLOAD`). |
| `uploaded_at` | `timestamptz` NULL | UTC-время активации (`ACTIVE`); `NOT NULL` для `ACTIVE` и `DELETED` (бывших `ACTIVE`), `NULL` для `PENDING_UPLOAD` / `FAILED_UPLOAD`. |
| `uploaded_by` | `uuid` NOT NULL | FK `users(id) ON DELETE RESTRICT`. |
| `deleted_at` | `timestamptz` NULL | `NOT NULL` строго при `status = 'DELETED'`. |
| `deleted_by` | `uuid` NULL | FK `users(id) ON DELETE RESTRICT`; `NOT NULL` строго при `status = 'DELETED'`. |
| `blob_deleted_at` | `timestamptz` NULL | Фиксирует подтверждённое физическое удаление объекта из Blob (допускается только для `DELETED` и `FAILED_UPLOAD`). |

### 5.2. Таблица `statement_document_events` (append-only аудит)

| Колонка | Тип PostgreSQL | Ограничения / назначение |
|---|---|---|
| `id` | `uuid` PK | Уникальный идентификатор события. |
| `owner_user_id` | `uuid` NOT NULL | Входит в составной FK `(owner_user_id, account_id, document_id) -> statement_documents(owner_user_id, account_id, id) ON DELETE RESTRICT`. |
| `account_id` | `uuid` NOT NULL | Привязка к счёту. |
| `document_id` | `uuid` NOT NULL | Ссылка на `statement_documents`. |
| `event_kind` | `varchar(24)` NOT NULL | Строго: `UPLOADED` \| `DELETED`. |
| `actor_user_id` | `uuid` NOT NULL | FK `users(id) ON DELETE RESTRICT`. |
| `request_id` | `uuid` NOT NULL | Идемпотентный ключ операции (`statement_documents.request_id` для `UPLOADED`, `delete_request_id` для `DELETED`). |
| `occurred_at` | `timestamptz` NOT NULL | Серверное UTC-время события. |
| `metadata_json` | `jsonb` NOT NULL | Минимальный нечувствительный контекст (`statementPeriod`, `byteSize`, `sha256Hex`); **запрещены** бинарные байты, `original_filename`, `storage_key` и токены. |

### 5.3. Ограничения целостности, переходы статусов и идемпотентность (M2)
1. **Составные UNIQUE-ограничения:**
   - `statement_documents`:
     - `UNIQUE (owner_user_id, account_id, id)` — основа составных FK;
     - `UNIQUE (owner_user_id, account_id, request_id)` — уникальность попытки загрузки;
     - `UNIQUE (owner_user_id, account_id, sha256_hex) WHERE status = 'ACTIVE'` — дедупликация активного контента;
     - `UNIQUE (owner_user_id, account_id, storage_key) WHERE storage_key IS NOT NULL` — исключительное владение одним ключом Blob ровно одной строкой;
     - `UNIQUE (owner_user_id, account_id, delete_request_id) WHERE delete_request_id IS NOT NULL` — идемпотентность удаления.
   - `statement_document_events`:
     - `UNIQUE (owner_user_id, account_id, document_id, event_kind)` — не более одного события `UPLOADED` и одного `DELETED` на документ;
     - `UNIQUE (owner_user_id, account_id, request_id, event_kind)`.
2. **Допустимые переходы статусов (`BEFORE UPDATE` триггер на `statement_documents`):**
   - `PENDING_UPLOAD → ACTIVE` (заполняет `uploaded_at`; запрещает менять `owner_user_id`, `account_id`, `statement_period`, `sha256_hex`, `byte_size`, `request_id`, `storage_key`);
   - `PENDING_UPLOAD → FAILED_UPLOAD` (попытка не активирована; `uploaded_at` остаётся `NULL`);
   - `ACTIVE → DELETED` (заполняет `deleted_at`, `deleted_by`, `delete_request_id`; не меняет неизменяемые поля);
   - `DELETED → DELETED` и `FAILED_UPLOAD → FAILED_UPLOAD`: разрешено **только** однократное выставление `blob_deleted_at` (`NULL → NOT NULL`) с обнулением `storage_key → NULL` после подтверждённого удаления объекта из Blob.
   - Любые иные переходы (`DELETED → ACTIVE`, `FAILED_UPLOAD → ACTIVE`, `ACTIVE → PENDING_UPLOAD`, правка `sha256_hex`/`statement_period`/`request_id`) **отклоняются триггером БД**.
3. **Запрет физического `DELETE`:**
   - `BEFORE DELETE` триггер на `statement_documents` запрещает физическое удаление строк (сохранение ссылочной целостности для будущей `HB-026`).
   - `BEFORE UPDATE OR DELETE` триггер на `statement_document_events` делает журнал событий строго append-only.
4. **Контракт пограничных случаев идемпотентности:**
   - **Повтор первоначального `request_id` загрузки после удаления документа:** строка с этим `request_id` имеет `status = 'DELETED'`. Повторный вызов с тем же `request_id` **не воскрешает** и не создаёт дубликат — сервер возвращает `409 REQUEST_ALREADY_DELETED`. Повторная загрузка того же PDF после удаления выполняется с **новым `request_id`** и создаёт новую запись (`new id`, `status = 'ACTIVE'`).
   - **Повторное удаление:** повтор с тем же `delete_request_id` для уже `DELETED` документа возвращает идемпотентный успех (`200 OK`, без второго события `DELETED`). Запрос удаления с **новым** `delete_request_id` для уже `DELETED` документа возвращает `404 NOT_FOUND` без мутаций.
   - **Незавершённая физическая очистка (`blob_deleted_at IS NULL`):** обычные операции чтения (`listStatements`, `GET /file`) **строго read-only** и **никогда** не запускают скрытые операции очистки Blob. Очистка выполняется только явно (см. §6.1).
5. **Детерминированная keyset-пагинация списка:**
   - Индекс: `CREATE INDEX statement_documents_active_list_idx ON statement_documents (owner_user_id, account_id, statement_period DESC, uploaded_at DESC, id DESC) WHERE status = 'ACTIVE';`
   - Сортировка всегда включает уникальный тай-брейкер `id DESC`: `ORDER BY statement_period DESC, uploaded_at DESC, id DESC`.
   - Курсор следующей страницы — кортеж `(statementPeriod, uploadedAt, id)` последней строки (валидируется на сервере; размер страницы фиксирован, например `24`). Исключены пропуски и дубли строк при совпадении `statement_period` и `uploaded_at`.

---

## 6. Устойчивый протокол Blob ↔ PostgreSQL и безопасность PDF (H1, M1)

### 6.1. Протокол взаимодействия Blob и PostgreSQL без гонок и «воскрешения» PDF (H1, усилено в R3)

> [!CAUTION]
> **Три жёстких инварианта H1 (R3):**
> 1. **Не более одного `putPrivate` на один `storage_key`:** повторный или конкурентный запрос с тем же `request_id` **никогда** не запускает второй `putPrivate(storage_key)` и не перезаписывает объект (`allowOverwrite: false`, `addRandomSuffix: false`).
> 2. **Запрет удаления активного объекта:** вызов `deletePrivate(storageKey)` **строго запрещён**, пока в PostgreSQL не зафиксировано `status IN ('DELETED', 'FAILED_UPLOAD')` для этой уникальной строки. При неизвестном исходе `COMMIT` активации (`PENDING_UPLOAD → ACTIVE`) компенсирующее удаление Blob **запрещено**.
> 3. **Истечение короткого lease (90 сек) или окна финализации (24 ч) НЕ считается доказательством завершения любого сетевого сбоя:** исключение необнаруживаемого повторного появления физически удалённого PDF обеспечивается (а) тем, что `ACTIVE` достигается только после завершения единственного `putPrivate` (значит при `ACTIVE → DELETED` в полёте нет `putPrivate`), (б) необратимостью терминальных статусов `FAILED_UPLOAD`/`DELETED`, и (в) явной ограниченной процедурой сверки префикса (`listPrivate`) с **повторной проверкой актуального состояния и принадлежности каждого ключа в PostgreSQL непосредственно перед `deletePrivate`** (включая tombstone-строки, у которых `storage_key` уже `NULL`).

Протокол использует те же 2 таблицы без фоновых очередей и состоит из 3 сериализованных фаз:

1. **Фаза 1 — Атомарное резервирование попытки в PostgreSQL ДО обращения к Blob:**
   - Сервер проверяет авторизацию, CSRF, валидность формы/PDF, фактическую изоляцию окружения (H2) и вычисляет `sha256_hex`.
   - В короткой транзакции PostgreSQL выполняется `INSERT ... ON CONFLICT (owner_user_id, account_id, request_id) DO NOTHING`, затем `SELECT ... FROM statement_documents WHERE owner_user_id = $owner AND account_id = $account AND request_id = $req FOR UPDATE`:
     - **Новая строка вставлена:** проверить наличие `ACTIVE` строки с тем же `(owner_user_id, account_id, sha256_hex)` (при наличии откатить и вернуть `409 DUPLICATE_STATEMENT` **до** обращения к Blob). Иначе коммитить `status = 'PENDING_UPLOAD'` с уникальным `storage_key = statements/<accountId>/<id>.pdf`, `uploaded_at = NULL`. Только этот вызов-создатель получает право выполнить единственный `putPrivate(storage_key)` в Фазе 2.
     - **Строка уже существовала (повторный или конкурентный запрос с тем же `request_id`):**
       - Если `(statement_period, sha256_hex)` не совпадают → `409 IDEMPOTENCY_CONFLICT`.
       - Если `status = 'ACTIVE'` → немедленный идемпотентный возврат (`200 OK`, 0 обращений к Blob).
       - Если `status = 'DELETED'` → отказ `409 REQUEST_ALREADY_DELETED` (удалённый документ не воскрешается).
       - Если `status = 'FAILED_UPLOAD'` → отказ `409 UPLOAD_ATTEMPT_FAILED` (клиент должен начать новую попытку с новым `requestId`).
       - Если `status = 'PENDING_UPLOAD'` → **второй `putPrivate` НЕ запускается!** Вне транзакции выполняется только read-only `headPrivate(storage_key)`:
         - если объект **уже присутствует** в Blob и его `size === byte_size` (создатель успел завершить `putPrivate`, но упал до/во время Фазы 3) → перейти сразу к Фазе 3 активации;
         - если объекта в Blob нет и `now() - created_at < ATTEMPT_LEASE_SECONDS` (например, `90` сек > `maxDuration = 60` сек) → вернуть ретраибельный `409 UPLOAD_IN_PROGRESS`;
         - если объекта в Blob нет и `now() - created_at >= ATTEMPT_LEASE_SECONDS` → в транзакции под `FOR UPDATE` перевести `PENDING_UPLOAD → FAILED_UPLOAD` (`blob_deleted_at = NULL`, чтобы возможный запоздавший сетевой `put` был обнаружен при сверке!) и вернуть `409 UPLOAD_ATTEMPT_FAILED` (клиент создаёт новую попытку с новым `requestId` и новым `storage_key`).
2. **Фаза 2 — Единственная запись PDF в Vercel Blob Private (только для создателя `PENDING_UPLOAD`):**
   - Вызывается `putPrivate(storageKey, pdfBytes, { access: 'private', contentType: 'application/pdf', addRandomSuffix: false, allowOverwrite: false, abortSignal: AbortSignal.timeout(30_000) })` (таймаут строго меньше `maxDuration = 60` сек функции).
   - **Если `putPrivate` завершился ошибкой или сетевым таймаутом (неопределённый исход на стороне Blob):**
     - Под `FOR UPDATE` сервер переводит `PENDING_UPLOAD → FAILED_UPLOAD` (сохраняя `storage_key` и `blob_deleted_at = NULL`, потому что запись могла успеть дойти до Blob) и возвращает `503 STORAGE_ERROR`.
     - Если процесс был убит до обновления статуса, строка остаётся `PENDING_UPLOAD` и безопасно обрабатывается либо повтором с тем же `requestId` (через `headPrivate` в Фазе 1), либо переводом в `FAILED_UPLOAD` по истечении `ATTEMPT_LEASE_SECONDS` в явной процедуре очистки.
3. **Фаза 3 — Активация в PostgreSQL под `FOR UPDATE` (`PENDING_UPLOAD → ACTIVE`):**
   - В одной транзакции PostgreSQL: `SELECT ... FROM statement_documents WHERE id = $id AND owner_user_id = $owner AND account_id = $account FOR UPDATE`.
   - Если `status !== 'PENDING_UPLOAD'` (например, попытка уже переведена в `FAILED_UPLOAD` после истечения lease — **запоздавший `putPrivate`**): транзакция **отклоняет активацию** (0 записей, `409 UPLOAD_ATTEMPT_FAILED`), объект остаётся на очистку под `FAILED_UPLOAD` (`blob_deleted_at = NULL`).
   - Если `status === 'PENDING_UPLOAD'`: выполняется `UPDATE ... SET status = 'ACTIVE', uploaded_at = now()` + `INSERT INTO statement_document_events (event_kind = 'UPLOADED', ...)`.
   - **Исход 3a — Успешный `COMMIT`, потеря HTTP-ответа клиенту:** документ уже `ACTIVE`; повтор с тем же `requestId` в Фазе 1 возвращает `200 OK` без обращения к Blob.
   - **Исход 3b — Доказанный отказ `23505` по `active_sha256_uq` (конкурентная загрузка того же `SHA-256` с другим `requestId`):** транзакция откатилась; отдельным `UPDATE` под `FOR UPDATE` проигравшая строка переводится `PENDING_UPLOAD → FAILED_UPLOAD`, и **только после коммита `FAILED_UPLOAD`** выполняется best-effort `deletePrivate(storageKey)` (никогда не затрагивая `storage_key` победителя!). При сбое `deletePrivate` остаётся `blob_deleted_at = NULL` для последующей явной очистки. Клиенту возвращается `409 DUPLICATE_STATEMENT`.
   - **Исход 3c — Неопределённый исход `COMMIT` (обрыв TCP / таймаут на `COMMIT`):**
     - **Компенсирующее `deletePrivate(storageKey)` СТРОГО ЗАПРЕЩЕНО!**
     - Возвращается `503 COMMIT_OUTCOME_UNKNOWN`. Повтор с тем же `requestId` в Фазе 1: если `COMMIT` прошёл → `200 OK` (`ACTIVE`, PDF цел); если откатился → `headPrivate(storageKey)` подтверждает наличие PDF и завершает Фазу 3 без повторного `putPrivate`.
4. **Удаление (`deleteStatement`):**
   - **Шаг 1 (транзакция PostgreSQL под `FOR UPDATE`):** проверяет владение и статус (`ACTIVE → DELETED` с записью `deleted_at`, `deleted_by`, `delete_request_id` и события `DELETED`). Так как `ACTIVE` достигается только после завершения единственного `putPrivate(storageKey)`, в момент `ACTIVE → DELETED` в полёте **нет** конкурирующего `putPrivate` для этого ключа — риск «воскрешения» удалённого активного PDF устранён.
   - **Шаг 2 (физическое удаление Blob):** **только после коммита Шага 1** вызывается `deletePrivate(storageKey)`. При подтверждённом успехе (или `404` от Blob) фиксируется `blob_deleted_at = now()`, `storage_key = NULL`.
   - **Шаг 3 (неопределённый/неуспешный `deletePrivate`):** `status` остаётся `DELETED`, `blob_deleted_at = NULL`; документ немедленно возвращает `404` на `GET /file`, а физический объект доудаляется явной процедурой очистки.
5. **Явная ограниченная процедура очистки и авторитативная сверка префикса (уточнение A, без фоновых демонов и без скрытой очистки в чтениях):**
   - Обычные чтения (`listStatements`, `GET /file`) **строго read-only** и не выполняют очистку или скрытые записи.
   - Явная ограниченная по batch и пагинации сервисная процедура `reconcileAndCleanupStatementBlobs` (с документированным способом явного повторного запуска по `batchLimit` / `listCursor`):
     1. Переводит просроченные `PENDING_UPLOAD` старше `ATTEMPT_LEASE_SECONDS` (`90` сек) под `FOR UPDATE` в `FAILED_UPLOAD` (`blob_deleted_at = NULL`, не считая истечение lease доказательством завершения записи) — это гарантирует, что запоздавший `putPrivate` не сможет активировать строку.
     2. Для ограниченного batch строк `status = 'DELETED' AND blob_deleted_at IS NULL AND storage_key IS NOT NULL`: **непосредственно перед `deletePrivate`** повторно проверяет актуальный статус/принадлежность строки в PostgreSQL; удаляет объект только если статус терминальный (`DELETED`), затем фиксирует `blob_deleted_at = now()`, `storage_key = NULL`.
     3. Для ограниченного batch строк `status = 'FAILED_UPLOAD' AND blob_deleted_at IS NULL AND storage_key IS NOT NULL`: повторно проверяет актуальный статус в PostgreSQL перед `deletePrivate`; если `now() - created_at >= FINAL_CLEANUP_GRACE_HOURS` (`24` часа — консервативная задержка, **не** обещающая доказательного ограничения любого сетевого сбоя) И повторная проверка `headPrivate` подтвердила отсутствие объекта, фиксирует `blob_deleted_at = now()`, `storage_key = NULL`.
     4. **Авторитативная сверка префикса (`listPrivate(prefix = 'statements/<accountId>/', limit, cursor)`):** для каждого обнаруженного ключа разбирает детерминированный формат `statements/<accountId>/<documentId>.pdf`. Неопознанные или чужие ключи (не соответствующие формату/счёту или не имеющие подтверждённой строки владения в PostgreSQL) **НЕ удаляются** (возвращаются в счётчике `skippedUnknownKeys`). Для каждого распознанного ключа **непосредственно перед `deletePrivate`** выполняется scoped-проверка актуальной строки `(owner_user_id, account_id, id)` в PostgreSQL:
        - если строка в статусе `ACTIVE` или `PENDING_UPLOAD` (в том числе если она была создана **после** начала сверки между снимком и `listPrivate`) → объект **строго сохраняется**;
        - если строка находится в необратимом терминальном статусе `FAILED_UPLOAD` или `DELETED` (включая уже финализированный tombstone с `storage_key IS NULL`, если запоздавший объект появился после финализации) → объект безопасно удаляется через `deletePrivate` (без затрагивания `ACTIVE`/`PENDING_UPLOAD` соседей).

### 6.2. Безопасность PDF, multipart, CSRF и приватность (M1)
- **Честные границы валидации PDF:** проверка префикса `%PDF-1.`/`%PDF-2.` и маркера `%%EOF` является **базовым форматным фильтром** (отсекает HTML/SVG/ZIP/текст/битые файлы), **но НЕ доказывает отсутствие вредоносного или активного содержимого внутри PDF** (встроенный JavaScript, действия `/Launch`/`/OpenAction`/`/URI`, формы, полиглоты).
- **Защита от активного содержимого (defense-in-depth без преждевременного OCR/антивируса):**
  - PDF никогда не парсится на сервере в `HB-025`, не рендерится через `dangerouslySetInnerHTML`, `pdf.js` или `<iframe>` внутри origin приложения.
  - Просмотр открывается в **новой вкладке** (`target="_blank" rel="noopener noreferrer"`, решение `Q-HB25-05`) через потоковый `GET /api/statements/[id]/file?disposition=inline|attachment` с жёсткими заголовками:
    - `Content-Type: application/pdf` (фиксировано сервером);
    - `X-Content-Type-Options: nosniff`;
    - `Cache-Control: private, no-store`;
    - `X-Frame-Options: DENY`;
    - `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; form-action 'none'`;
    - `Referrer-Policy: no-referrer`;
    - `Content-Disposition: inline; filename="statement-YYYY-MM.pdf"; filename*=UTF-8''...` (или `attachment`) с жёстко санитизированным именем файла (удалены управляющие символы, CR/LF, `/`, `\`, `..`, кавычки).
  - Внешний антивирусный сервис и OCR намеренно не внедряются в `HB-025`, чтобы не передавать приватные банковские выписки третьим сторонам и не раздувать инфраструктуру.
- **Ограничения `multipart/form-data` на `POST /api/statements`:**
  - Проверка заголовка `Content-Type: multipart/form-data` и предварительная проверка `Content-Length` (если передан) + потоковый подсчёт байт с жёстким отсечением: максимум `4 МиБ` на файл PDF и максимум `4 МиБ + 64 КиБ` на всё тело multipart-запроса.
  - Строгий allowlist частей формы: ровно `1` файловая часть (`file`) и ровно 2 текстовых поля (`statementPeriod`, `requestId`); лишние файлы или неизвестные поля отклоняются (`400 INVALID_INPUT`).
- **CSRF и авторизация:**
  - `POST /api/statements`: строгая проверка заголовка `Origin` (и `Sec-Fetch-Site` при наличии) на точное совпадение с разрешённым origin приложения (fail-closed при отсутствии/несовпадении `Origin`) + серверная проверка сессии `HB-007` и `requireOwnedAccount`.
  - Server Actions (`list`, `delete`): встроенная CSRF-проверка Next.js + `HB-007` + `requireOwnedAccount`.
  - `NO_ACCOUNT` и чужой `documentId`: `NO_ACCOUNT` → `403 FORBIDDEN` (счёт не создаётся); чужой/несуществующий/удалённый `documentId` → единообразный `404 NOT_FOUND`.
- **Приватность логов (`BR-10`, `NEXT-LOG-001`):**
  - В логах и ответах об ошибках запрещены бинарные данные PDF, `original_filename` (может содержать ФИО/IBAN/номер счёта), `storage_key`, `BLOB_READ_WRITE_TOKEN` и сырые ошибки драйвера. Логируются только `correlationId`, код ошибки и этап.

---

## 7. Изоляция вкладки «Выписки» в `/analytics` и UX (M3)

На основе фактического кода [src/features/analytics/analytics-screen.tsx](../../src/features/analytics/analytics-screen.tsx#L55) (строки 55, 642–700):
- **Доменный `View` не меняется:** `type View = 'CHECKPOINTS' | 'MONTHS' | 'FUNDING'` в `src/domain/analytics/contracts.ts` остаётся полностью нетронутым.
- **Отдельное UI-состояние вкладки:** в `AnalyticsScreen` вводится локальный UI-тип `type AnalyticsTab = View | 'STATEMENTS'` и состояние `activeTab` (по умолчанию `'CHECKPOINTS'`), отдельное от финансового `view`:
  - Клик по вкладке «Выписки» (`Statements` / `Kontoauszüge`) переключает только `activeTab = 'STATEMENTS'`, **не** вызывая `changeView`, **не** очищая `selectedCheckIds`, `filters`, `previous`, `day`, `knowledge`, `choices` и `page`.
  - Возврат с «Выписок» на ранее открытую финансовую вкладку (`next === view`) переключает только `activeTab` обратно — **0 лишних запросов** к финансовой аналитике и 100% сохранность фильтров, `H/K`, выбранных контрольных точек и пагинации.
  - Переключение с «Выписок» на *другую* финансовую вкладку (`next !== view`) обновляет `activeTab` и вызывает существующий `changeView(next)`.
- **Независимость от ошибок и загрузки финансовой аналитики:**
  - `<Tab value="STATEMENTS" ... />` **никогда не блокируется** финансовыми флагами `isBusy` или `error` (`disabled={false}`).
  - Если загрузка финансовой аналитики (`openAnalytics`) завершилась ошибкой (например, сбой финансового чтения или `STORAGE_ERROR`), авторизованный владелец со счётом всё равно может переключиться на вкладку «Выписки» и полноценно работать с архивом PDF.
  - Пока `activeTab === 'STATEMENTS'`, финансовые блоки (карточка сводки, `sourcesSettings`, `filterControls`, финансовый `error` и финансовый `tabpanel`) скрываются через `hidden` (без размонтирования, чтобы сохранить всё их состояние), а в отдельном `<Box role="tabpanel" id="analytics-statements-panel" aria-labelledby="analytics-statements-tab">` рендерится `<StatementsTab />`.
- **Навигация и адаптивность (`D62`):**
  - Без нового пункта в `AppShell`.
  - Вкладка «Выписки» лениво подгружает список выписок только при первом открытии вкладки (`async-defer-await`).
  - RU/DE/EN, mobile-first (`320×640`, карточки без горизонтального скролла и с `overflowWrap: 'anywhere'`) и desktop (`1280×900`, аккуратные строки MUI), light/dark темы, явный диалог подтверждения удаления и понятные ошибки с кнопкой «Повторить».

---

## 8. Декомпозиция на проверяемые этапы реализации (`create-planning-doc`)

Реализация каждого этапа начинается **только** после независимого ревью R3 и отдельного разрешения владельца.

### Этап HB-025-P1 — Домен, миграция `0006`, fail-closed хранилище и протокол H1/M2
- **Состав:** `src/domain/statements/*`, `drizzle/0006_statement_documents.sql`, `statement-repository.ts`, `src/infrastructure/statements/{config,vercel-blob-store,local-statement-store}.ts`.
- **Критерии приёмки (5):**
  1. Чистый `domain/statements` валидирует `YYYY-MM`, базовый формат PDF (`%PDF-`/`%%EOF`, `<= 4 МиБ`), `SHA-256`, `requestId`/`deleteRequestId`, имя файла и keyset-курсор без импортов React/Next/MUI/Drizzle/`@vercel/blob`.
  2. Миграция `0006` создаёт `statement_documents` и `statement_document_events` со всеми составными FK/UNIQUE, триггером переходов статусов, запретом физического `DELETE` и детерминированным индексом `(statement_period DESC, uploaded_at DESC, id DESC)`.
  3. Реализован протокол H1 (`PENDING_UPLOAD → Blob put → ACTIVE`) с запретом `deletePrivate` при неизвестном `COMMIT`, безопасным возобновлением попытки и явной процедурой очистки (без скрытой очистки в чтениях).
  4. Конфигурация хранилища fail-closed разделяет `production`, `preview` и `isolated-local` (H2).
  5. Интеграционные тесты против одноразового локального PostgreSQL подтверждают нулевое влияние на `B/A/R/S/F`, `aggregate_revision`, `recorded_seq` и `month_closings`.
- **Тесты (7):** `HB25-S01`, `HB25-S02`, `HB25-S04`, `HB25-S05`, `HB25-S06`, `HB25-S11`, `HB25-S14`.

### Этап HB-025-P2 — Авторизованные маршруты, безопасность PDF и изоляция окружений
- **Состав:** `src/app/api/statements/route.ts`, `src/app/api/statements/[id]/file/route.ts`, `src/app/analytics/statements-actions.ts`, `src/app/statements-boundary.ts`, `src/features/statements/use-cases.ts`.
- **Критерии приёмки (5):**
  1. Все операции независимо проверяют `HB-007` сессию и владение счётом; `NO_ACCOUNT` возвращает `FORBIDDEN`, чужой/удалённый `id` возвращает `404 NOT_FOUND`.
  2. `POST /api/statements` enforces строгий CSRF (`Origin`/`Sec-Fetch-Site`), лимиты multipart (`1` файл, `<= 4 МиБ` PDF, `<= 4 МиБ + 64 КиБ` тело) и базовый PDF-фильтр.
  3. `GET /api/statements/[id]/file` потоково отдаёт PDF с `Content-Type: application/pdf`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `X-Frame-Options: DENY`, `CSP: default-src 'none'; frame-ancestors 'none'; form-action 'none'`, `Referrer-Policy: no-referrer` и санитизированным `Content-Disposition`.
  4. Проверены все пограничные кейсы идемпотентности (повтор `requestId` после удаления → `409 REQUEST_ALREADY_DELETED`, повторное удаление, keyset-пагинация, fail-closed env).
  5. Логи и ошибки не содержат PDF-байтов, `original_filename`, `storage_key` и секретов.
- **Тесты (7):** `HB25-S03`, `HB25-S07`, `HB25-S08`, `HB25-S09`, `HB25-S10`, `HB25-S15`, `HB25-S16`.

### Этап HB-025-P3 — Изолированная вкладка «Выписки», i18n, D62 UI QA и Preview Gate
- **Состав:** `src/features/statements/{statements-tab.tsx,presentation.ts}`, точечная интеграция `activeTab` в `src/features/analytics/analytics-screen.tsx`, ключи `messages/{ru,de,en}.json`.
- **Критерии приёмки (5):**
  1. Вкладка «Выписки» добавлена в `/analytics` через локальный `AnalyticsTab` без изменения `domain/analytics/contracts.ts:View` и без нового пункта в `AppShell`.
  2. Переключение на «Выписки» и обратно не сбрасывает фильтры, `H/K`, выбранные контрольные точки и пагинацию других вкладок; вкладка «Выписки» остаётся доступной при ошибке загрузки финансовой аналитики.
  3. Полная симметричная локализация RU/DE/EN, загрузка за любой прошлый месяц, просмотр в новой вкладке, скачивание и удаление с подтверждением.
  4. Практическая UI QA (`D62`) пройдена на `320×640` (touch) и `1280×900` (mouse) в light/dark темах без перекрытий и горизонтального переполнения.
  5. Перед production-релизом выполнен обязательный Preview Private-Access Gate (H2) на изолированном Vercel Preview с синтетическими данными.
- **Тесты (5):** `HB25-S12`, `HB25-S13`, `HB25-S17`, `HB25-S18`, `HB25-S19`.

---

## 9. Стратегия верификации и Finance Gate
- **Unit & architecture:** `pnpm lint`, `pnpm typecheck`, `pnpm test` (включая `tests/architecture.test.ts` и тесты `domain/statements`).
- **PostgreSQL integration:** `pnpm test:integration` против одноразового локального Docker PostgreSQL (миграция `0000`..`0006` + повторный `db:migrate`, все сбои H1, ограничения M2, нулевое влияние на финансовые таблицы).
- **UI & D62 Practical UI QA:** компонентные тесты + Playwright E2E с `LocalFsStatementStore` (`320×640` и `1280×900`, RU/DE/EN, light/dark).
- **Pre-release Preview Gate (H2):** проверка приватного доступа к `*.private.blob.vercel-storage.com` и разделения store/DB на изолированном Preview.
- **Finance Gate:** семантика `scripts/check-finance-coverage.mjs` и 596 сценариев неизменны; при авторизованном коммите обновляются только контрольные LF SHA-256 хэши изменённых нормативных документов (`docs/TASKS.md`, `docs/OPEN_QUESTIONS.md`) в `tests/finance/coverage.json`.

---

## 10. Применённые проектные skills
`create-planning-doc`, `create-scenarios`, `define-architecture`, `verify-financial-invariants`, `security-best-practices` (Next.js server & React frontend references), `configure-project`, `vercel-react-best-practices`, `web-design-guidelines` + `D62`.
