---
trigger: model_decision
description: Use when reviewing changes, running final self-review on TS/TSX edits, or auditing a PR/branch via git diff to enforce scope discipline and Home Budget code quality.
---

# Diff-First Review & Code Quality Rules

To preserve context window and token limits while maintaining Codex quality standards (`scripts/codex-quality/lint.cjs` and `AGENTS.md`), review code via `git diff`:

1. **Inspect Diff, Not Full Files:**
   - Run `git diff --stat` first, then `git diff --unified=5`.
   - For larger changes, inspect layer by layer (`git diff -- src/domain`, `git diff -- src/features`, `git diff -- src/app`, `git diff -- tests`).
   - Only read surrounding file lines if `5` lines of diff context are insufficient to verify an invariant.

2. **Strict Scope Discipline (`+` Lines Only):**
   - Review and polish **only** newly added or directly modified hunks.
   - Preserve pre-existing dirty work, neighboring untouched code, and all existing tests (no style-driven edits or relaxed assertions).

3. **Mechanical & Readability Checklist on Changed TS/TSX:**
   - Enforce `curly: all`, `brace-style: 1tbs` without single-line blocks, and `max-statements-per-line: 1` (mirroring `scripts/codex-quality/lint.cjs`).
   - No nested ternaries or ternary control flow for auth, validation, errors, state, or financial decisions.
   - No `any` in `src/domain/`; no `Number`/float money math; explicit `if`/guard clauses.

4. **Domain, Layer & Security Verification on Diff:**
   - Verify all new imports obey `docs/architecture.json`.
   - Confirm lock order (`owner FOR UPDATE` before `account FOR UPDATE`), idempotent replay safety, and absence of unredacted sensitive data/secrets.

5. **Offload Large Diffs:**
   - If `git diff` exceeds ~400–500 lines or follows a long session, delegate review to an isolated subagent (`research` or `self`) with only the `git diff` output and Issue acceptance criteria.
