---
name: do-issue
description: >-
  Implement an existing GitHub Issue end-to-end by its issue number: fetch TZ via gh CLI,
  work in a feature branch, run tests and git-diff review, and post a structured verification
  report as an issue comment.
---

# Implement GitHub Issue (`do-issue`)

Execute a GitHub Issue systematically from its specification while keeping context usage small and preserving financial/architectural invariants.

## Steps

### 1. Load the Issue Specification
Fetch the issue via `gh` with `BypassSandbox: true`:

```powershell
gh issue view <number> --json number,title,state,labels,body,comments
```

Verify that the issue is `OPEN` and its acceptance criteria do not conflict with `AGENTS.md`, `docs/BUSINESS_RULES.md`, or `docs/OPEN_QUESTIONS.md`. If blocked or ambiguous, stop and ask the user.

### 2. Prepare a Clean Feature Branch
1. Check `git status -sb` (never discard unrelated dirty changes; ask the user if the tree is dirty).
2. Create or switch to a scoped branch from `main`:

```powershell
git checkout -b feat/issue-<number>-<short-slug>
```

*(Use `fix/issue-<number>-<short-slug>` for bug fixes.)*

### 3. Targeted Code Discovery
- Search with `rg -n` for exact symbols, routes, or boundaries mentioned in the issue.
- Read only relevant `StartLine`/`EndLine` slices (`<150` lines) within the issue's `Affected Layers`.

### 4. Specification-First Implementation
1. **Tests first:** Add or update scenario/unit/integration tests matching the issue's `Test Plan`. Never refactor, weaken, or delete pre-existing tests without explicit functional justification.
2. **Scoped implementation:** Write the minimal code required by `Acceptance Criteria`, obeying `docs/architecture.json`, `bigint` EUR cents, `Europe/Berlin` dates, and `clean-code-ts-react` / `code-simplifier` on directly edited hunks only.
3. **Finance guard:** If any file in `src/domain/`, write boundaries, or financial calculations is modified, follow `.agents/skills/verify-financial-invariants/SKILL.md`.

### 5. Local Verification
Run the required checks (use `pnpm.cmd` on Windows PowerShell if needed):
- Mandatory baseline: `pnpm lint`, `pnpm typecheck`, `pnpm test`, `pnpm build`.
- Conditional: `pnpm test:integration` (if DB/queries touched and Postgres is available), `pnpm test:e2e` (if UI flows touched), `node --test --test-reporter=tap tests/tooling/codex-quality-hooks.test.mjs` (if hook tooling touched).
- Record exact commands and actual observed counts. Mark any unrun check explicitly as `NOT EXECUTED` with reason.

### 6. Context-Saving Self-Review via `git diff`
Follow `.agent/rules/diff-review-and-quality.md`:
- Run `git diff --stat` and `git diff --unified=5` (split by layer if large).
- Verify `curly: all`, `1tbs` (no single-line blocks), `max-statements-per-line: 1`, no nested ternaries in control/finance logic, layer import boundaries, and zero secrets/real data.
- If `git diff` exceeds ~400–500 lines, delegate diff review to an isolated subagent (`research` or `self`) with only the diff and issue criteria.

### 7. Post Report Comment to the GitHub Issue
1. Write the report to `<Artifact Directory Path>/scratch/issue-report-<number>.md`:
   - `## Summary & Branch` (branch name, commit SHA if committed, concise summary)
   - `## Changed Files` (grouped by layer)
   - `## Acceptance Criteria & BR Coverage` (mapping each AC/BR to tests/code)
   - `## Verification Evidence` (exact commands + observed results; explicit `NOT EXECUTED` items)
   - `## Safety & Residual Risks` (synthetic data confirmation, limitations)
2. Post the comment with `BypassSandbox: true`:

```powershell
gh issue comment <number> --body-file "<scratch-path>\issue-report-<number>.md"
```

3. **Do not** run `gh issue close`, `gh pr merge`, or deploy automatically — wait for owner review and approval.
