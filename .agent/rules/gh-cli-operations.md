---
trigger: model_decision
description: Use whenever inspecting, creating, commenting on, or managing GitHub Issues or Pull Requests with the gh CLI in this repository.
---

# GitHub CLI (`gh`) Operations

1. **Windows Sandbox Execution:**
   - In this workspace, `gh` needs access to `%APPDATA%\GitHub CLI\config.yml` and GitHub network APIs, which the sandbox blocks.
   - Run `gh` commands with `BypassSandbox: true` (keeping preparation, file editing, and local verification sandboxed).

2. **Duplicate & Scope Hygiene:**
   - Before creating an issue, check existing issues (`gh issue list --state all --limit 50`).
   - Keep issues small, single-concern, and traceable to `HB-*`, `BR-*`, `docs/DECISIONS.md`, and `tests/scenarios/`.
   - Never include real bank figures, account IDs, PDFs, `.env` values, or credentials in issue bodies or comments.

3. **Human Ownership Gates:**
   - Never run `gh pr merge`, auto-deploy, or `gh issue close` without explicit owner approval.
   - When preparing PR descriptions, follow `.github/pull_request_template.md` and report only actually executed commands and observed counts.
