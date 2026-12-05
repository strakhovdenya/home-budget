---
trigger: always_on
---

# Home Budget — Antigravity Guardrails

1. **Financial & Data Invariants:**
   - Money is integer minor units (`bigint` EUR cents); never use floating-point or `Number` money math.
   - Dates use `Europe/Berlin` calendar semantics; keep bank observation date and financing month separate.
   - Closing/paying obligations releases reserves; **never automatically debit the bank balance**.
   - Full reserves only for unpaid obligations; closed month versions remain immutable.
   - Never commit or log real user bank figures, PDFs, account IDs, secrets, or tokens. Synthetic fixtures only.

2. **Architecture & Purity:**
   - Follow `docs/architecture.json`: `app -> features -> domain -> shared/pure` and `infrastructure -> domain + shared/pure`.
   - Never import React, Next.js, MUI, Emotion, Drizzle, or `next-intl` in `src/domain/` or `src/shared/pure/`.

3. **Context & Scope Economy:**
   - Locate targets with `rg -n` before reading; read only bounded `StartLine`/`EndLine` slices (`<150` lines) instead of whole large files.
   - Touch only authorized files for the active task; never refactor unrelated code or weaken existing tests.
