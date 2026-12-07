# HB-030 / Issue #36 — Отчёт о верификации (приёмка и релизная финализация R3)

**Ветка:** `feat/issue-36-hb-030-simplified-confirmations` (от базового коммита `f8e41cd67e5194e90a412fde465ffd2d683279cf`)  
**Статус в `docs/TASKS.md`:** `Done` — **Приёмка владельцем:** `2026-12-07` (независимое ревью R3 ZIP **APPROVED — Critical 0 / High 0 / Medium 0 / Low 0**, SHA-256 `acf7ad34625799cde51f8616dc3310beaa10d9db3050d4d876c8b66901b0f22c`)  
**Статус релизного гейта на момент коммита документации:** принятая реализация R3 верифицирована локально (целевой R3 + предрелизный прогон E2E до коммита); **полные GitHub Actions (`CI` + `docs-check`) для PR HEAD и merged `main` SHA, а также инспекция Vercel staging/production выполняются после фиксации отпечатка и протоколируются в PR/Issue/финальном отчёте** (без пост-CI правок отчёта).

---

## 1. Целевые правки R3 (`Medium 2 / Low 0` после R2-ревью)

| # | Вердикт | Файл / строка | Суть правки и подтверждение |
|---|---|---|---|
| **R3-1** | `AGREED` | [update-budget-screen.tsx](../../src/features/budget-updates/update-budget-screen.tsx#L777-L781) | В `compactRoutineOrder` добавлено условие `&& !showAllocationInputs` (`showAllocationInputs = allocationsExpanded \|\| !autoSummaryValid`). Теперь карточка `Review` (`order: 2`) выводится сразу под банком только когда сводка распределения валидна и свёрнута. При ручном раскрытии «Изменить распределение» (`allocationsExpanded = true`) или невалидном остатке (`!autoSummaryValid`) форма на `< lg` переключается в порядок `Bank -> Allocations -> Edits -> Review`, сохраняя стабильное монтирование `<TextField name="balance">`, блокировку авто-синхронизации `HB-028` и перевод фокуса на `allocation-0` при ошибке суммы. Добавлена регрессия в [hb030-month-start-ui.test.tsx](../../tests/hb030-month-start-ui.test.tsx#L1614-L1659). |
| **R3-2** | `AGREED` | `8` адаптированных тестовых файлов (`auth.spec.ts`, `budget-draft-lifecycle.test.tsx`, `finance-proof.ts`, `layout-journey.ts`, `finance.spec.ts`, `hb0191-ui.test.tsx`, `onboarding.spec.ts`, `update-budget.test.tsx`) | Все `68` механических замечаний (`curly: all`, multiline `1tbs`, `max-statements-per-line: 1`) устранены исключительно в непосредственно изменённых операторах без переформатирования нетронутых legacy-строк и при полном сохранении ассертов, фикстур, моков и сценариев взаимодействия. Итоговый прогон `checkChanges` (`scripts/codex-quality/lint.cjs`) по всем `20` изменённым/новым TS/TSX-файлам: **`PASS` (`20` файлов, `0` замечаний)**. |

---

## 2. Свежие целевые проверки R3 (актуально для финального состояния R3)

| Проверка | Среда / команда | Наблюдаемый результат |
|---|---|---|
| `checkChanges` (`scripts/codex-quality/lint.cjs`) | `node -e "...checkChanges..."` по всем `+`-строкам `git diff` и [hb030-month-start-ui.test.tsx](../../tests/hb030-month-start-ui.test.tsx) | **`PASS`** (`20` TS/TSX-файлов, `findings: []`, `0` замечаний) |
| ESLint на затронутых файлах | `node node_modules/eslint/bin/eslint.js --max-warnings=0 ...` (`20` файлов) | `exit 0` (`0` warnings/errors) |
| TypeScript + Next build (Docker) | `next typegen && tsc --noEmit && next build` (локальный `pnpm.cmd typecheck` на Windows заблокирован правами кэша `@swc/core` `os error 5`, поэтому выполнено в чистом Docker) | `exit 0` (`R3_TYPECHECK_AND_BUILD=OK`) |
| Прямо затронутые unit/component наборы | `vitest run tests/hb030-month-start-ui.test.tsx tests/update-budget.test.tsx tests/budget-draft-lifecycle.test.tsx tests/hb0191-ui.test.tsx tests/hb020-ux-presentation.test.ts tests/hb028-single-entry.test.tsx` | **`6 passed (6)`**, **`66 passed (66)`** (`40.95s`; `hb030-month-start-ui.test.tsx`: `19/19`) |
| Целевая проверка `320×640` и кейс auth `B-13` | `hb030-r3-targeted-qa.mjs` (`next start` + PG18 + Chromium, RU `light`/`dark`, `320×640` touch) | `exit 0`: `B-13 passed`; на `320×640` (`light` и `dark`): свёрнутая рутина `Bank (167..557) -> Review (569..689, submit: 615..676) -> Edits (738..799)`; после «Изменить распределение» `Bank (267..771) -> Allocations (819..1195) -> Edits (1256..1317) -> Review (1475..1607)` + фокус на `allocation-0` при ошибке суммы; после ввода `bad` фокус остаётся на `balance` и `Allocations (819..1219)` выше `Review (1499..1614)`; после возврата `1050.00` рутина восстанавливается с коммитом в БД (`overflowX: 0`, `errors: []`). |
| Целевые кейсы finance E2E | `node --import tsx scripts/e2e/finance-run.ts --case=D-03,D-09,D-11,D-14` | `exit 0` (`HB21 D PASS`: `lint-D`, `next-typegen`, `typecheck`, `own-next-build`, `D-03`, `D-09`, `D-11`, `D-14` — все `exit 0`) |
| Целевой кейс onboarding E2E | `node --import tsx scripts/e2e/onboarding-run.ts --focused-c --case=C-03` | `exit 0` (`HB21 B-maintenance+C PASS`: `lint`, `next-typegen`, `typecheck`, `build`, `C-03` — `exit 0`) |
| Документация и чистота diff | `python scripts/check_agent_docs.py` и `git diff --check` | `exit 0` (`22 core files, 10 Codex skills, architecture JSON`); `git diff --check` — `0` замечаний |

---

## 3. Не выполнялось локально на R3 (`NOT EXECUTED`) и обязательный релизный гейт

- **Не повторялись локально на R3 (после принятия R3; свежее полное выполнение делегировано штатным GitHub Actions `CI` и `docs-check`):**
  - Полный локальный Vitest suite (`vitest run`, все `74` файла) — выполняется в GitHub Actions `CI` (`TZ=UTC`)
  - Полный локальный PostgreSQL integration suite (`vitest.integration.config.ts`, `18` файлов) и `DB17` — выполняются в GitHub Actions `CI` на PG18
  - Локальная матрица таймзон (`TZ=America/Los_Angeles`), миграции × 2 и Finance Gate (`check-finance-coverage.mjs check`) — выполняются в GitHub Actions `CI`
  - Расширенные опциональные наборы `scripts/e2e/layout-run.ts`, `scripts/e2e/onboarding-run.ts` (`C-00..C-02`, `C-04`) и `tests/tooling/codex-quality-hooks.test.mjs` (`NOT EXECUTED` на финальном отпечатке R3)
  - Живой Google OAuth, Neon DDL/writes, автоматический production promote/rollback в Vercel (`NOT EXECUTED` в рамках релиза)
- **Обязательные предрелизные прогоны перед коммитом (выполняются сразу после заморозки документации и хэша `docs/TASKS.md`):** полные `node --import tsx scripts/e2e/run.ts --auth` и `node --import tsx scripts/e2e/finance-run.ts --verify`; их фактические результаты фиксируются в описании PR, комментарии Issue и финальном отчёте релиза.
- **Разделение свидетельств:** полный прогон **R2** (раздел 4) приведён исключительно как историческая база до правок R3; свежие полные доказательства для финального HEAD предоставляют `scripts/e2e/run.ts --auth`, `scripts/e2e/finance-run.ts --verify` и workflow GitHub Actions `CI` + `docs-check`.

---

## 4. Историческая база верификации R2 (до правок R3, только для справки)

В предыдущем раунде **R2** (до точечных правок `compactRoutineOrder` и форматирования 8 тестовых файлов) были полностью пройдены с кодом `0`:
- `check_agent_docs.py`, `eslint . --max-warnings=0`, `next typegen && tsc --noEmit`, `next build`
- `vitest run` (`TZ=UTC`): `74/74` файлов, `1265/1265` тестов (`hb030-month-start-ui.test.tsx`: `18/18`)
- `scripts/db-migrate.ts` × 2 (`MIGRATE_X2_OK`), PG18 integration (`18/18` файлов, `559/559` тестов), `TZ=America/Los_Angeles` (`16/16`, `552/552`), `DB17` (`2 passed | 16 skipped`), `check-finance-coverage.mjs check` (`596` сценариев)
- `run.ts --auth` (`HB21-A PASS`), `finance-run.ts --verify` (`HB21 D PASS`), D62 Browser QA (`15` проверок RU/EN/DE light/dark `320×640` & `1280×900`, `overflowX: 0`).
- **Границы кода не менялись со времён R2:** `src/domain/**`, `src/infrastructure/**`, `drizzle/**`, `src/app/page.tsx`, `src/app/update-budget/page.tsx`, `src/features/budget-updates/budget-draft-provider.tsx`, `src/features/shell/app-shell.tsx`, `package.json`, `pnpm-lock.yaml`, `docs/architecture.json`, статус `Review` и SHA-256 `docs/TASKS.md` (`b0056be74071f1d17cb05cf1c9c5f569e6635323ded1c440a10f7bbfe6f6983a`) в `tests/finance/coverage.json` сохранены без изменений.
