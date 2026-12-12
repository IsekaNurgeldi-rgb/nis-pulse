<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->

## NIS Pulse project rules

- All personal data goes through `withUser()` from `src/db` (RLS). Never take a user id from client input.
- Every new table with `user_id` needs RLS + policy in a migration; `tests/integration/rls.test.ts` fails otherwise.
- Every UI string lives in `messages/{ru,kk,en}.json`; keys must match in all three (unit test).
- Unbuilt features show an honest state. No fake data, no dead buttons (ТЗ §35–36).
- Grade maths must be deterministic code with tests, never the AI.
