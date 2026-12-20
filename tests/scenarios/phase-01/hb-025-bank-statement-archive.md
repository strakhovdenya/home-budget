# Phase 01: HB-025 — Архив банковских выписок (сценарии приёмки, R3)

- **Статус:** Утверждённые сценарии приёмки `HB-025` (R3 + 3 обязательных уточнения A/B/C; реализация P1–P3 авторизована владельцем 2026-12-20; `HB25-S19` реальный Preview Gate отложен до авторизованной публикации).
- **Связанные документы:** [технический план HB-025 (R3)](../../../docs/planning/hb-025-bank-statement-archive.md), [концепция HB-026 (R2)](../../../docs/planning/hb-026-statement-parsing-analytics-concept.md), [BUSINESS_RULES.md](../../../docs/BUSINESS_RULES.md) (`BR-01`..`BR-11`), [core-rules.md](core-rules.md), [OPEN_QUESTIONS.md](../../../docs/OPEN_QUESTIONS.md#hb-025--hb-026--архив-и-аналитика-банковских-выписок-owner-decisions-2026-12-20).
- **Фикстуры:** исключительно синтетические минимальные PDF-байты (`%PDF-1.4 ... %%EOF`) и синтетические суммы в целых евро-центах (`bigint`). Реальные выписки, IBAN, ФИО и секреты запрещены (`BR-10`).
- **Календарь:** `Europe/Berlin`.

---

## Матрица сценариев

| ID | Группа | Проверяемый контракт | Уровень доказательства (после разрешения реализации) |
|---|---|---|---|
| `HB25-S01` | Загрузка и привязка | Загрузка валидного PDF за календарный месяц, отличный от даты загрузки (`PENDING_UPLOAD → ACTIVE`) | Unit + PG Integration |
| `HB25-S02` | Прошлые месяцы, несколько PDF и пагинация (M2) | Загрузка нескольких разных PDF за один месяц и произвольных прошлых месяцев с пропусками; детерминированная keyset-пагинация `(statement_period DESC, uploaded_at DESC, id DESC)` | PG Integration + UI |
| `HB25-S03` | Безопасность PDF, multipart и CSRF (M1) | Отклонение не-PDF/полиглотов, пустого файла, > 4 МиБ, > 1 файловой части / лишних полей multipart, невалидного/будущего `YYYY-MM`, отсутствующего/чужого `Origin` (CSRF) | Unit + Route Handler |
| `HB25-S04` | Дедупликация | Отклонение повторной загрузки бинарно идентичного активного PDF (`SHA-256`) до записи в Blob, даже под другим именем или за другой месяц | PG Integration + UI |
| `HB25-S05` | Идемпотентность и гонки (H1, M2) | Повторный запрос с тем же `requestId`, конфликт `requestId` с другим payload, параллельная гонка двух загрузок (`23505` → `FAILED_UPLOAD` → безопасная очистка проигравшего) | PG Integration |
| `HB25-S06` | Сбои Blob ↔ PostgreSQL (H1) | Потеря ответа после `COMMIT`, неопределённый исход `COMMIT` (запрет `deletePrivate`), неопределённый `put`/`del`, остановка процесса между фазами, неуспешная компенсация и безопасная явная очистка | Unit + PG Integration |
| `HB25-S07` | Авторизация и `NO_ACCOUNT` | Отказ без сессии, отказ для чужого владельца (`404`) и для `NO_ACCOUNT` (`403`, счёт не создаётся) на всех операциях | Route Handler + PG Integration |
| `HB25-S08` | Просмотр, скачивание и заголовки (M1, `Q-HB25-05`) | Потоковая отдача приватного PDF (`inline` для новой вкладки и `attachment`), полный набор security headers (`CSP`, `nosniff`, `DENY`, `no-store`, `no-referrer`), отсутствие публичных URL | Route Handler + Integration |
| `HB25-S09` | Санитизация и Path Traversal (M1) | Опасное имя файла (`../../secret\r\nX-Injected: 1.pdf`), непрозрачный серверный `storage_key`, безопасный `Content-Disposition` | Unit + Route Handler |
| `HB25-S10` | Безопасное удаление и повторная загрузка (M2) | `ACTIVE → DELETED` + физическое удаление Blob; повторное удаление (тот же `deleteRequestId` vs новый); повтор старого `requestId` загрузки → `409 REQUEST_ALREADY_DELETED`; повторная загрузка с новым `requestId` → новый `id` | PG Integration + UI |
| `HB25-S11` | Целостность БД и приватность логов (M2) | Запрет физического `DELETE`, запрет недопустимых переходов статусов триггером, append-only `statement_document_events`, отсутствие скрытой очистки в чтениях, отсутствие PII/секретов в логах | PG Integration |
| `HB25-S12` | Изоляция вкладки «Выписки» (M3) | 4-я вкладка через локальный `AnalyticsTab` без изменения `domain/analytics:View` и `AppShell`; ленивая загрузка; 0 лишних финансовых запросов при возврате | Component + Playwright |
| `HB25-S13` | D62 Practical UI QA | RU/DE/EN, `320×640` (touch) и `1280×900` (mouse), light/dark MUI, без горизонтального переполнения/перекрытий, ошибки и повтор | Playwright E2E |
| `HB25-S14` | Финансовые инварианты (негативные) | Нулевое влияние загрузки/просмотра/скачивания/удаления PDF на `B/A/R/S/F`, checkpoints, резервы, накопления, `D36`, `aggregate_revision`, `recorded_seq` и `month_closings` | PG Integration |
| `HB25-S15` | Изоляция окружений fail-closed (H2) | Отказ при несогласованных `HB_STATEMENT_STORAGE_DRIVER`/`HB_STATEMENT_STORAGE_TARGET`/`VERCEL_ENV` и запрет `vercel_blob` в локальных тестах / `local_fs` в prod/preview | Unit + Config |
| `HB25-S16` | Незавершённая очистка и явный cleanup (H1, M2) | Обычный `list`/`GET` не чистит `blob_deleted_at IS NULL`; явная процедура очистки безопасно доудаляет только `DELETED`/`FAILED_UPLOAD` и зависшие `PENDING_UPLOAD > 15 мин` | PG Integration |
| `HB25-S17` | Сохранность финансового состояния при переключении (M3) | Переключение на «Выписки» и обратно сохраняет фильтры дат/месяцев, `H/K`, выбранные контрольные точки для сравнения и стек пагинации без сброса | Component + Playwright |
| `HB25-S18` | Доступность архива при ошибке финансовой аналитики (M3) | При отказе `openAnalytics` (финансовая ошибка на `/analytics`) вкладка «Выписки» остаётся активной и позволяет загружать/просматривать/удалять PDF | Component + Playwright |
| `HB25-S19` | Preview Private-Access Gate (H2, предрелизный) | На изолированном Vercel Preview с выделенным preview Private Blob Store: прямой raw Blob URL отклонён (`401`/`403`), `/api/statements/[id]/file` работает по сессии, store/DB отличны от production | Manual / Preview Gate (pre-release) |

---

## Детальные спецификации

### HB25-S01 — Загрузка PDF с привязкой к календарному месяцу независимо от даты загрузки
- **GIVEN:** Авторизованный владелец со счётом `acc-1`, дата `Europe/Berlin` `2026-12-20`, подтверждённое состояние: `B = 100000` (€1000.00, `observed_date = 2026-12-18`), `A = {2026-12: 100000}`, `R = 20000`, `S = 10000`, `F[2026-12] = 70000`, `aggregate_revision = 5`, `recorded_seq = 5`.
- **WHEN:** `2026-12-20` владелец загружает синтетический PDF `stmt-oct.pdf` (1024 байта, `%PDF-1.4 ... %%EOF`) с `statementPeriod = "2026-10"` и `requestId = req-1`.
- **THEN:**
  - Запись создаётся как `PENDING_UPLOAD`, файл загружается в приватное хранилище по серверному ключу `statements/<acc-1>/<id>.pdf`, запись активируется `ACTIVE` + событие `UPLOADED`.
  - Возвращается `201 Created` с непрозрачным UUIDv4 `id`, `statementPeriod = "2026-10"`, `uploadedAt` в UTC, `byteSize = 1024`, `mimeType = "application/pdf"`, `status = "ACTIVE"`.
  - Не требуется существования строки `2026-10` в `budget_periods`.
  - **Негативные проверки:** `B`, `A`, `R`, `S`, `F`, `last_bank_observed_date = 2026-12-18`, `aggregate_revision = 5`, `recorded_seq = 5` не изменились.

### HB25-S02 — Несколько разных PDF за месяц, произвольные прошлые месяцы и детерминированная пагинация (M2)
- **GIVEN:** Авторизованный владелец, дата `2026-12-20`, пустой архив.
- **WHEN:** Загружаются два разных PDF за `2026-10` (в т.ч. с одинаковым `uploaded_at` в тесте), один за `2024-03` и один за `2026-11`; затем запрашивается список с малым размером страницы (`limit = 2`) по keyset-курсору `(statementPeriod, uploadedAt, id)`.
- **THEN:**
  - Все 4 файла приняты без требования промежуточных месяцев или checkpoints.
  - Страницы 1 и 2 возвращают строго все 4 уникальных документа без пропусков и дублей в порядке `(statement_period DESC, uploaded_at DESC, id DESC)`.

### HB25-S03 — Серверная валидация PDF, лимиты multipart и CSRF (M1)
- **GIVEN:** Авторизованный владелец, дата `Europe/Berlin` `2026-12-20`.
- **WHEN:** Отправляются невалидные запросы к `POST /api/statements`:
  1. `fake.pdf` с `Content-Type: application/pdf`, но содержимым `<html><script>alert(1)</script></html>`.
  2. PDF с заголовком `%PDF-1.4`, но без завершающего `%%EOF` (усечённый/битый файл).
  3. Файл размером `0` байт или `4 194 305` байт (> `4 МиБ`), либо multipart-запрос с суммарным телом `> 4 МиБ + 64 КиБ`.
  4. Multipart-запрос с двумя файловыми частями (`file` × 2) или неизвестным полем.
  5. Валидный PDF с `statementPeriod = "2027-01"` (будущий месяц) или `"2026-13"`.
  6. Валидный PDF с отсутствующим или чужим заголовком `Origin: https://evil.example` (CSRF).
- **THEN:**
  - Все 6 случаев отклоняются (`400` / `403` / `413` / `422`) безопасными типизированными кодами.
  - В Blob не записано ни одного объекта; в `statement_documents` не добавлено ни одной строки.

### HB25-S04 — Защита от повторной загрузки одинаковых активных файлов (`SHA-256`)
- **GIVEN:** У владельца есть `ACTIVE` выписка `doc-1` за `2026-10` с `sha256 = H_A`.
- **WHEN:** Владелец загружает те же байты `H_A` с новым `requestId = req-2`, другим именем `copy-nov.pdf` и периодом `2026-11`.
- **THEN:**
  - Фаза 1 отклоняет запрос с `409 DUPLICATE_STATEMENT` (`existingDocumentId = doc-1`, `existingStatementPeriod = "2026-10"`) **до** обращения к Blob.
  - `doc-1` не изменён, новых строк и объектов Blob нет.

### HB25-S05 — Идемпотентность `requestId`, конкурентные загрузки с одинаковым и разными `requestId` (H1, M2, R3)
- **GIVEN:** Авторизованный владелец.
- **WHEN:**
  1. Успешная загрузка `PDF_A` за `2026-10` с `req-10` повторяется с тем же `req-10`, `2026-10` и `PDF_A`.
  2. Повторяется `req-10` с другим `PDF_B` (или `2026-09`).
  3. **Конкурентные загрузки с ОДИНАКОВЫМ `requestId` (`req-same`):** запрос 1 создал `PENDING_UPLOAD` и находится в Фазе 2 (`putPrivate` в полёте), в этот момент приходит параллельный запрос 2 с тем же `req-same` и тем же `PDF_D`.
  4. **Конкурентные загрузки с РАЗНЫМИ `requestId` (`req-11`, `req-12`):** одновременно загружаются идентичные `PDF_C` за `2026-11`.
- **THEN:**
  - (1) Идемпотентный `200 OK` без повторного обращения к Blob и без дубликата в БД.
  - (2) `409 IDEMPOTENCY_CONFLICT` без мутаций.
  - (3) **Для `storage_key` выполняется строго 1 вызов `putPrivate`:** запрос 2 **не запускает** второй `putPrivate`; пока объект не появился в Blob в пределах `ATTEMPT_LEASE_SECONDS`, запрос 2 получает `409 UPLOAD_IN_PROGRESS`; если запрос 1 уже записал объект в Blob и упал до Фазы 3, запрос 2 через `headPrivate` завершает Фазу 3 под `FOR UPDATE`, и ровно один из них активирует `ACTIVE`.
  - (4) Ровно один запрос становится `ACTIVE` (`201`); проигравший получает `23505`, сначала фиксирует `PENDING_UPLOAD → FAILED_UPLOAD` в БД, и только после этого вызывает `deletePrivate(loserStorageKey)` (не затрагивая победителя) и возвращает `409 DUPLICATE_STATEMENT`.

### HB25-S06 — Сбои Blob ↔ PostgreSQL, неизвестный `COMMIT`, запоздавший `putPrivate` и остановка процесса (H1, R3)
- **GIVEN:** Авторизованный владелец, контролируемая симуляция сбоев БД и `StatementBlobStore`.
- **WHEN:**
  1. **Потеря ответа после `COMMIT`:** Фаза 3 успешно коммитит `ACTIVE`, но HTTP-ответ теряется; клиент повторяет запрос с тем же `requestId`.
  2. **Неопределённый исход `COMMIT`:** соединение с PostgreSQL рвётся во время `COMMIT` Фазы 3 (подвариант A: БД реально закоммитила `ACTIVE`; подвариант B: БД откатила транзакцию и осталась `PENDING_UPLOAD`).
  3. **Неопределённый `putPrivate` (таймаут сети):** `putPrivate` рвётся по таймауту, но на стороне Blob запись могла успеть завершиться (или дойти с задержкой).
  4. **Запоздавший `putPrivate` против `FAILED_UPLOAD` / активации:** запрос 1 завис на `putPrivate`, по истечении `ATTEMPT_LEASE_SECONDS` строка переведена в `FAILED_UPLOAD`, после чего запоздавший `putPrivate` завершается и пытается выполнить Фазу 3 активации.
  5. **Остановка процесса между Фазой 1 и Фазой 3:** процесс убит после `putPrivate` до Фазы 3; клиент повторяет запрос с тем же `requestId`.
  6. **Неуспешная компенсация / неопределённый `del`:** после `FAILED_UPLOAD` или `DELETED` вызов `deletePrivate` падает с сетевой ошибкой.
  7. **Защита от повторного появления удалённого PDF:** документ дошёл до `ACTIVE`, затем удалён (`ACTIVE → DELETED` + `deletePrivate`).
- **THEN:**
  - (1) Повтор возвращает `ACTIVE` (`200 OK`) без повторной записи в Blob.
  - (2) **В обоих подвариантах `deletePrivate` НЕ вызывается!** Возвращается `503 COMMIT_OUTCOME_UNKNOWN`. При повторе с тем же `requestId`: подвариант A возвращает `ACTIVE` (PDF цел и доступен); подвариант B через `headPrivate` подтверждает наличие PDF и завершает `PENDING_UPLOAD → ACTIVE` без повторного `putPrivate`.
  - (3) Попытка переходит в `FAILED_UPLOAD` с `blob_deleted_at = NULL`, возвращается `503 STORAGE_ERROR`; объект остаётся под контролем явной очистки и сверки (`HB25-S16`).
  - (4) Фаза 3 под `FOR UPDATE` видит `status = 'FAILED_UPLOAD'`, **отклоняет активацию** (`409 UPLOAD_ATTEMPT_FAILED`); `storage_key` остаётся с `blob_deleted_at = NULL` для последующего обнаружения и удаления (`HB25-S16`).
  - (5) Повтор с тем же `requestId` через `headPrivate(storage_key)` доводит тот же `document_id` до `ACTIVE` без второго `putPrivate` и без второго ключа.
  - (6) Статус остаётся `FAILED_UPLOAD`/`DELETED` с `blob_deleted_at = NULL` (документ недоступен по `GET /file`) до повторной очистки.
  - (7) Поскольку `ACTIVE` достигается только после завершения единственного `putPrivate` (`allowOverwrite: false`), в момент удаления нет конкурирующего `putPrivate` для этого ключа — удалённый PDF не может повторно появиться.

### HB25-S07 — Авторизация каждого обращения и `NO_ACCOUNT`
- **GIVEN:** Владелец A (`acc-A`, `doc-A`), владелец B (`acc-B`), пользователь C (`NO_ACCOUNT`), неавторизованный клиент.
- **WHEN:** Вызываются `list`, `POST /api/statements`, `GET /api/statements/doc-A/file`, `delete(doc-A)`.
- **THEN:** Неавторизованный → `401`/`FORBIDDEN`; `NO_ACCOUNT` → `403 FORBIDDEN` без создания `accounts`; владелец B → единообразный `404 NOT_FOUND` без утечки факта существования `doc-A`.

### HB25-S08 — Просмотр в новой вкладке, скачивание и заголовки безопасности (M1, `Q-HB25-05`)
- **GIVEN:** Владелец A и активная выписка `doc-A` (`2026-10`).
- **WHEN:** Запрашиваются `GET /api/statements/doc-A/file?disposition=inline`, `?disposition=attachment` и невалидный `?disposition=bad`.
- **THEN:**
  - Для `inline` и `attachment`: `200 OK`, байты совпадают по `SHA-256`, заголовки содержат `Content-Type: application/pdf`, `X-Content-Type-Options: nosniff`, `Cache-Control: private, no-store`, `X-Frame-Options: DENY`, `Content-Security-Policy: default-src 'none'; frame-ancestors 'none'; form-action 'none'`, `Referrer-Policy: no-referrer` и соответствующий `Content-Disposition`.
  - Невалидный `disposition` → `400 INVALID_INPUT`. Raw URL Blob и токены нигде не раскрываются.

### HB25-S09 — Санитизация имени файла и Path Traversal / Header Injection (M1)
- **GIVEN:** Авторизованный владелец.
- **WHEN:** Загружается валидный PDF с именем `../../secret\r\nX-Injected: 1.pdf`.
- **THEN:** `storage_key` строго `statements/<accountId>/<documentId>.pdf`; `original_filename` санитизирован; в `Content-Disposition` отсутствуют CR/LF и обход пути.

### HB25-S10 — Безопасное удаление, повторное удаление и повтор `requestId` после удаления (M2)
- **GIVEN:** Активная выписка `doc-1` за `2026-10` (`requestId = req-1`, `sha256 = H_A`).
- **WHEN:**
  1. Владелец удаляет `doc-1` с `deleteRequestId = del-1`.
  2. Повторяет удаление `doc-1` с тем же `del-1`.
  3. Пытается удалить `doc-1` с новым `del-2`.
  4. Повторяет первоначальную загрузку с тем же `req-1` и `H_A`.
  5. Загружает тот же файл `H_A` за `2026-10` с **новым** `req-2`.
- **THEN:**
  - (1) `doc-1` → `DELETED`, `deleted_at`/`deleted_by`/`delete_request_id` заполнены, записано событие `DELETED`, бинарный PDF удалён (`blob_deleted_at` заполнен, `storage_key = NULL`), `GET /file` → `404`.
  - (2) Идемпотентный `200 OK`, второго события `DELETED` нет.
  - (3) `404 NOT_FOUND`, мутаций нет.
  - (4) `409 REQUEST_ALREADY_DELETED` — удалённый документ не воскрешается.
  - (5) `201 Created`, создаётся новая запись `doc-2` (`id != doc-1`, `status = 'ACTIVE'`), историческая `doc-1` сохранена.

### HB25-S11 — Ограничения БД, запрет физического `DELETE` и приватность логов (M2)
- **GIVEN:** Строки в `statement_documents` и `statement_document_events`.
- **WHEN:** Прямые SQL-запросы пытаются: (1) выполнить `DELETE FROM statement_documents`, (2) перевести `DELETED → ACTIVE` или изменить `sha256_hex`/`statement_period`, (3) выполнить `UPDATE`/`DELETE` в `statement_document_events`.
- **THEN:** Все 3 операции отклоняются триггерами PostgreSQL. В логах отсутствуют байты PDF, `original_filename`, `storage_key` и секреты.

### HB25-S12 — Компактная вкладка «Выписки» без изменения `View` и `AppShell` (M3)
- **GIVEN:** Авторизованный владелец открывает `/analytics`.
- **WHEN:** Просматривается `AppShell` и открывается вкладка «Выписки».
- **THEN:**
  - Число пунктов меню `AppShell` не изменилось.
  - Доменный `View` (`CHECKPOINTS | MONTHS | FUNDING`) не расширен.
  - До первого клика на «Выписки» запрос списка выписок не выполняется.

### HB25-S13 — Практическая UI QA (`D62`): RU/DE/EN, `320×640` и `1280×900`, light/dark
- **GIVEN:** Синтетический архив из 3 выписок (включая длинное имя файла).
- **WHEN:** Выполняются загрузка, просмотр (ссылка в новой вкладке), скачивание, обработка дубликата и удаление в RU, DE, EN на `320×640` (touch) и `1280×900` (mouse) в light/dark темах.
- **THEN:** Все тексты, даты (`Europe/Berlin`) и ошибки читаемы; нет горизонтального скролла, перекрытий и обрезания кнопок.

### HB25-S14 — Негативные финансовые инварианты (полная изоляция от бюджета и отчётов)
- **GIVEN:** Активный checkpoint `C1` (`B = 80000`, `2026-12-10`), `A = {2026-12: 50000, 2027-01: 30000}`, `R[2026-12] = 20000`, `S[2026-12] = 10000`, `D36` (`safeAvailable = 20000`, `safeDailyLimit = 1666` на `2026-12-20`), закрытый отчёт `2026-11` (`v1`, `end_balance_cents = null`, `INCOMPLETE`, `correction_pending = false`).
- **WHEN:** Выполняются загрузка PDF за `2026-11` и `2026-12`, просмотр, скачивание и удаление PDF за `2026-11`.
- **THEN:** `B`, `observed_date`, `A`, `R`, `S`, `F`, `safeAvailable`, `safeDailyLimit`, `aggregate_revision`, `recorded_seq`, число финансовых записей и закрытый отчёт `2026-11` v1 (включая `correction_pending = false` и `end_balance_cents = null`) полностью неизменны.

### HB25-S15 — Fail-closed фактическая изоляция окружений: эффективная идентичность Blob Store (OIDC/token) и Neon pooled/direct (H2, R3, уточнения B/C)
- **GIVEN:** Модуль preflight/конфигурации хранилища (`src/infrastructure/statements/config.ts`) и Neon DB target guard (`src/infrastructure/db/target-guard.ts`).
- **WHEN:** Передаются ошибочные и легитимные конфигурации до любых облачных записей или миграций (исключительно вымышленные URL/credential fixtures):
  1. `VERCEL_ENV=production` + `driver=local_fs`.
  2. `VERCEL_ENV=preview` + `target=production`.
  3. `NODE_ENV=test` + `driver=vercel_blob`.
  4. `HB_LOCAL_STATEMENT_DIR` внутри `public/` или отсутствующий `HB_STATEMENT_STORAGE_DRIVER`.
  5. **Эффективная идентичность Blob Store (уточнение B):** корректные preview labels (`VERCEL_ENV=preview`, `driver=vercel_blob`, `target=preview`), но фактический `storeId` (из `BLOB_STORE_ID` в режиме OIDC или из `BLOB_READ_WRITE_TOKEN` в статическом режиме) равен `HB_FORBIDDEN_PROD_BLOB_STORE_ID` или не совпадает с `HB_STATEMENT_BLOB_STORE_ID`; либо конфликт двух механизмов (одновременно заданы `BLOB_STORE_ID` и `BLOB_READ_WRITE_TOKEN`); либо неполная конфигурация.
  6. **Neon pooled + direct (уточнение C):** (a) легитимная пара `DATABASE_URL` (`ep-preview-pooler.eu-central-1.aws.neon.tech`) и `DATABASE_URL_UNPOOLED` (`ep-preview.eu-central-1.aws.neon.tech`) с совпадением endpoint и имени БД; (b) смешанная пара preview/prod (один URL указывает на preview, второй на production pooled или direct host); (c) неверное имя БД или отсутствующие ожидаемые/запрещённые настройки на Preview.
- **THEN:** Легитимная пара (6a) проходит валидацию; все ошибочные комбинации (1–5, 6b–6c) немедленно отклоняются fail-closed (`STORAGE_UNAVAILABLE` / `STORAGE_ENV_MISMATCH` / `DATABASE_ENV_MISMATCH`) **до** любых облачных вызовов Blob (`0` вызовов провайдера), открытия DB-соединения или миграции `0006`, без fallback и без утечки секретов/URL в логах. Existing local-only guard `requireLocalDatabaseTargets` не ослаблен.

### HB25-S16 — Отсутствие скрытой очистки в чтениях, повторная проверка PG перед deletePrivate, гонка с новым PENDING/ACTIVE и запоздавший объект после tombstone (H1, M2, R3, уточнение A)
- **GIVEN:** В БД есть: `ACTIVE` `doc-a`; `DELETED` `doc-d` (`blob_deleted_at IS NULL`); свежий `FAILED_UPLOAD` `doc-f1` (возраст 15 мин, `blob_deleted_at IS NULL`, объект ещё не появился в Blob, но запоздавший `putPrivate` прилетает на 16-й минуте); старый финализированный tombstone `doc-f2` (`FAILED_UPLOAD`, возраст 25 ч, `blob_deleted_at IS NOT NULL`, `storage_key IS NULL`, после чего запоздавший объект всё равно появляется по ключу `statements/<acc>/<doc-f2>.pdf`!); свежий `PENDING_UPLOAD` `doc-p1` (возраст 30 сек < `ATTEMPT_LEASE_SECONDS`); зависший `PENDING_UPLOAD` `doc-p2` (возраст 120 сек > `ATTEMPT_LEASE_SECONDS`); неопознанный/чужой ключ `statements/<acc>/untracked-foreign.pdf` без строки в БД.
- **WHEN:**
  1. Выполняются обычные чтения `listStatements` и `GET /api/statements/doc-a/file`.
  2. На 15-й минуте запускается явная ограниченная процедура `reconcileAndCleanupStatementBlobs` (с `batchLimit` и пагинацией `listPrivate`), причём **между снимком ключей и `listPrivate` в БД возникает новый `PENDING_UPLOAD` / `ACTIVE` документ `doc-new`** и его объект попадает в выдачу `listPrivate`.
  3. На 16-й минуте прилетают запоздавшие `putPrivate` для `doc-f1` и для уже финализированного tombstone `doc-f2` (`storage_key IS NULL`).
  4. На 17-й минуте снова запускается `reconcileAndCleanupStatementBlobs`.
- **THEN:**
  - (1) `listStatements` и `GET /file` выполняют **0 вызовов** `deletePrivate`/`listPrivate` и **0 записей** в БД.
  - (2) `doc-p2` (но не `doc-p1`!) сначала переводится в `FAILED_UPLOAD`; `doc-d` удаляется и финализируется; `doc-f1` (< 24 ч) не финализируется после `404`; **новый `doc-new` (возникший между снимком и `listPrivate`) повторно проверяется в PostgreSQL перед `deletePrivate` и НЕ удаляется** (файл остаётся доступным); неопознанный ключ `untracked-foreign.pdf` без доказательства владения **НЕ удаляется** (`skippedUnknownKeys = 1`); `doc-a` и `doc-p1` нетронуты.
  - (3)–(4) На 17-й минуте `reconcileAndCleanupStatementBlobs` обнаруживает по префиксу/tombstone оба запоздавших объекта (`doc-f1` и уже финализированный `doc-f2` со `storage_key IS NULL`), повторно подтверждает их необратимый терминальный статус в PostgreSQL и безопасно удаляет их из Blob, **не затрагивая `ACTIVE`/`PENDING_UPLOAD` соседей**.

### HB25-S17 — Сохранность финансового состояния при переключении вкладок (M3)
- **GIVEN:** На `/analytics` на вкладке «Остатки» пользователь задал фильтр дат, выбрал 2 контрольные точки для сравнения, открыл `sourcesSettings` (`H/K`) и перешёл на страницу 2.
- **WHEN:** Пользователь переключается на вкладку «Выписки», загружает/просматривает выписку и возвращается на вкладку «Остатки».
- **THEN:** Все фильтры, выбранные контрольные точки, `H/K` и текущая страница вкладки «Остатки» сохранены без сброса, и **не выполнено** лишнего запроса `openAnalytics`/`readAnalytics`.

### HB25-S18 — Доступность архива «Выписки» при ошибке загрузки финансовой аналитики (M3)
- **GIVEN:** Авторизованный владелец со счётом открывает `/analytics`, но серверный вызов `openAnalytics` возвращает ошибку (`STORAGE_ERROR`).
- **WHEN:** Пользователь кликает по вкладке «Выписки».
- **THEN:** Вкладка «Выписки» не заблокирована, открывается и позволяет просматривать список, загружать, открывать и удалять PDF-выписки независимо от ошибки финансовой аналитики; при возврате на вкладку «Остатки» финансовая ошибка с кнопкой «Повторить» остаётся на месте.

### HB25-S19 — Предрелизный Preview Isolation & Private-Access Gate (H2, R3, уточнения B/C)
- **GIVEN:** Изолированный Vercel Preview деплой с выделенным preview Vercel Blob Private Store и синтетической preview веткой Neon PostgreSQL (отличными от Production). На этапе локальной реализации P1–P3 проверяется preflight-код и negative paths на синтетических mock/fixtures; реальный изолированный Vercel Preview Gate остаётся обязательным предрелизным шагом и выполняется только после отдельной авторизации публикации.
- **WHEN:**
  1. **До любых облачных миграций и записей** выполняется preflight-проверка эффективной идентичности Blob Store (OIDC `BLOB_STORE_ID` или статический `BLOB_READ_WRITE_TOKEN`, без конфликта механизмов, `actualStoreId === HB_STATEMENT_BLOB_STORE_ID !== HB_FORBIDDEN_PROD_BLOB_STORE_ID`) и обеих строк Neon DB (`DATABASE_URL` pooled и `DATABASE_URL_UNPOOLED` direct, принадлежность одной preview-цели, исключение pooled и direct production targets), плюс негативная проверка в изолированном тестовом прогоне.
  2. После прохождения preflight на реальном изолированном Preview загружается синтетический PDF через UI/API; выполняется прямой неавторизованный `GET` по raw URL `*.private.blob.vercel-storage.com/...` и авторизованный `GET /api/statements/[id]/file`.
- **THEN:** (1) Preflight подтверждает фактическое разделение ресурсов, а ошибочные production credentials / конфликты OIDC+token / смешанные pooled+direct URL при preview labels гарантированно блокируются до любых записей/миграций (`0` вызовов провайдера); (2) на реальном Preview прямой raw URL возвращает `401`/`403`, а авторизованный маршрут стримит PDF с полным набором security headers.
