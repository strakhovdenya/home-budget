---
name: plan-issue
description: >-
  Create a structured, specification-first technical specification (TZ) in a GitHub Issue
  via gh CLI after checking docs/TASKS.md, BR-* rules, architecture boundaries, and
  existing GitHub issues. Use when planning a feature, bugfix, or HB-* task as a GitHub Issue.
---

# Plan GitHub Issue (`plan-issue`)

Create a tightly scoped, reviewable technical specification (TZ) as a GitHub Issue without wasting context or duplicating existing issues.

## Steps

### 1. Gather Input & Minimal Spec Context
1. Identify the target task from the user prompt (feature request, bug, or `HB-*` ID).
2. Use targeted search (`rg -n`) and bounded `read_file` slices (`StartLine`/`EndLine`) on only the relevant sections of:
   - `docs/TASKS.md` (check status, dependencies, existing issue links)
   - `docs/BUSINESS_RULES.md` (relevant `BR-*` rules)
   - `docs/DECISIONS.md` and `docs/OPEN_QUESTIONS.md` (active constraints or blockers)
   - `docs/architecture.json` (affected layers and prohibitions)
3. If an unresolved ambiguity or open owner question blocks the specification, stop and document the question in `docs/OPEN_QUESTIONS.md` (or ask the user) before creating an issue.

### 2. Check Existing GitHub Issues for Duplicates
Run `gh` with `BypassSandbox: true` (sandbox blocks AppData config and network):

```powershell
gh issue list --state all --limit 50 --json number,title,state,labels
```

Confirm no open or recently closed issue already covers the exact same scope.

### 3. Draft the Technical Specification (TZ)
Keep the scope small enough for one coherent branch/PR:
- **Title:** `[HB-NNN] <Short title>` or `<type>(<scope>): <short title>`
- **Body template:**
  - `## Goal & Scope` / `## Non-Goals`
  - `## Traceability` (`HB-*`, `BR-*`, `docs/DECISIONS.md`, `tests/scenarios/...`)
  - `## Affected Layers & Constraints` (layers from `docs/architecture.json`; explicitly list what must NOT change, e.g., schema, existing tests, finance formulas)
  - `## Acceptance Criteria` (at most **5** atomic, verifiable criteria)
  - `## Test Plan` (at most **7** explicit test cases, including negative financial invariants; for UI tasks include Practical UI QA D62: desktop + 320px mobile, RU/DE/EN, light/dark)
  - `## Security & Privacy Scope` (auth/ownership checks, synthetic fixtures only)
  - `## Validation Recipe` (exact commands from `GEMINI.md`)

Present the draft title, labels, and body to the user for approval before calling `gh issue create`.

### 4. Create the Issue After User Confirmation
1. Write the approved Markdown body to a temporary file inside the conversation scratch directory (`<Artifact Directory Path>/scratch/issue-body.md`) so the repository stays clean.
2. Create the issue with `BypassSandbox: true`:

```powershell
gh issue create --title "<title>" --body-file "<scratch-path>\issue-body.md" --label "<labels>"
```

3. Return the created issue number and URL.
4. If tied to an `HB-*` task in `docs/TASKS.md`, ask whether to record `→ #<number>` next to the task ID (do not edit `docs/TASKS.md` silently).
