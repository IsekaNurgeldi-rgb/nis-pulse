# CLAUDE.md

Project rules for Claude Code live in `AGENTS.md` (read it first). This file adds the owner's speed rules.

## Speed mode (owner's standing rules)
- Start the task right away; no long plans or step-by-step narration, no long interim reports.
- Don't re-read unchanged files or scan the whole project for a local change; search for the exact symbol.
- Targeted edits, not file rewrites. Reuse existing components. No new dependencies without need; never reinstall installed ones.
- Batch independent commands; run independent work in parallel. Use subagents only when it really cuts total time.
- Test what changed first, then one whole-project check before finishing. No endless re-verification.
- Never trade away: working features, design quality, data safety, security, finished tasks.
- Decide reversible technical questions yourself. Never disable safety checks, delete important data, bypass access limits, or add paid services without the owner's consent.
- After each big task, note what was slow and stop doing it.

## Fast commands
- `pnpm check` — tsc + cached eslint + unit tests in parallel (~3 s warm). Use this as the inner loop.
- `pnpm vitest run <file>` — one test file. Integration tests need `TEST_DATABASE_URL` / `TEST_DATABASE_OWNER_URL`.
- `pnpm test:e2e -g "<name>" --project desktop --trace off` — one e2e test (build first only when app code changed).
- Local Postgres stops when the container restarts: `pg_ctlcluster 16 main start`.
