# GEMINI.md — Global Rules

## 1. Language, Output & Artifacts
- **Reasoning & Code**: Think internally in English. Keep code, identifiers, commit messages, and technical comments in English.
- **User Output**: Write chat replies and artifacts in Russian (or the user's prompt language).
- **Zero Fluff**: No greetings, task restatement, step-by-step narration, or code echo. Report only: changed files (1-line summary each), verification/restart command if needed, and blockers.
- **Artifact Discipline**: Skip creating/updating `task.md`, `implementation_plan.md`, and `walkthrough.md` for straightforward tasks (<=2 files) unless explicitly requested or in Plan mode. Keep required walkthroughs to brief bullet diffs.

## 2. Environment (Windows)
- **Built-in Tools First**: Prefer native file search, grep, read, and edit tools over terminal commands.
- **PowerShell Only**: Use native Windows PowerShell syntax (never Unix-only `grep`, `head`, `tail`, `sed`, `awk`). Inside Git repos, prefer `git grep -n` over `Select-String`/`Get-ChildItem` to respect `.gitignore`.
- **Capped Output**: Run allowed checks in quiet mode and truncate verbose logs (`pytest -q --tb=short` or `<cmd> 2>&1 | Select-Object -Last 30`). Never redirect command output to temp files (e.g., `output.txt`) to read later.

## 3. Search, Reads & Token Economy
- **Search Before Read**: Locate exact target files/symbols via search before opening files.
- **Strict Scope**: Read and edit ONLY task-relevant files. Never browse directories speculatively. Exception: you may read a directly referenced type, interface, or schema file to prevent compile/type errors.
- **Balanced Reads**: Read target files <800 lines in a single call instead of slicing into chunks. For files >800 lines, read only the target line range around the match. Never re-read files already in context.
- **Parallel Batching**: Batch independent search, read, and edit calls in one turn.
- **Subagent Discipline**: Do not spawn broad auditor subagents unless explicitly requested. When subagents are requested, pass narrow file scopes and enforce these read limits.

## 4. Code Integrity, Maintenance & Stop-Loss
- **Minimal Edits**: Patch only necessary lines; never refactor unrelated code.
- **No Side Effects**: Never create temporary helper scripts (`.py`, `.sh`, `.ps1`) or temp output files, and never auto-modify repo configs unless requested.
- **Project Map Sync**: If `.agents/rules/project-context.md` exists and you add, delete, rename, or split key modules (or change deploy/SDK configs), minimally patch it in the final turn (keep <=45 lines). Do not touch it on routine bugfixes.
- **Strict Adherence**: Never silently swap configured AI model IDs, API versions, or dependencies.
- **No Unsolicited Builds**: NEVER run full project builds (`npm run build`, `next build`, `vite build`, `cargo build`, etc.) or full test suites unless explicitly requested by the user.
- **Targeted Verification & Circuit Breaker**: Verify changes only via fast, single-file checks or a specific test file (e.g., `npx tsc --noEmit <file>` or `pytest <test_file> -q`). Stop after 2 failed fix attempts and report the exact error + root-cause hypothesis instead of looping.