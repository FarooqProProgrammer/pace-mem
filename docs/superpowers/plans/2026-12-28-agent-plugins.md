# Multi-agent plugins Implementation Plan

**Goal:** pace-mem installs in Claude Code, Cursor, Codex and Gemini CLI, with memory skills, agents and a save reminder.
**Spec:** docs/superpowers/specs/2026-12-28-agent-plugins-design.md
**Execution:** in this session, test first, one commit per task.

## Global Constraints
- Node >= 22.13; installed plugins need no `npm install`; hooks always exit 0.
- Version 0.2.0 everywhere. No secrets in code or logs.

## Review Focus
- Host already continuing because of a reminder: no second reminder (Task 2 test).
- User's own `.cursor/skills/mem-save`: never overwritten or removed (Task 4 test).
- Database created by 0.1.0: opens and works (new table is `IF NOT EXISTS`, Task 2).
- Gemini stdout must always be JSON, also when the worker is down (Task 2 test).
- Memory saved without `project`: lands in the workspace's project (Task 1 test).

## Tasks
- [ ] 1. Fixes: `hookCommand` joins paths for `t.platform` (existing test); `projectCwd(env, cwd)` in `shared/config.ts`, sent by `mcp/server.ts` as `cwd` on both save tools.
- [ ] 2. Reminder. `Store.markEdited(sessionId, at?)`, `Store.unsavedEdits(sessionId, project): boolean`,
  `Store.takeReminder(sessionId, project): boolean` (table `reminders`). Routes `POST /api/events` (edit tools only),
  `/api/sessions/stop` -> `{remind}`, `/api/sessions/compact` -> `{unsaved}`. Setting `saveReminder` (default true).
  `hosts.ts`: event `pre-compact`, `MemInput.continuing/codex`, per-host replies, `gemini` host.
  Tests: `test/reminder.test.ts`.
- [ ] 3. Packages. `content/{skills,agents,instructions.md}`; `scripts/package.mjs` copies them into `plugin/`
  and builds `gemini/`; static manifests and hook files. Test: `test/packages.test.ts` (no drift, versions match,
  hook commands name events the hosts know, Gemini agent frontmatter only name/description).
- [ ] 4. Cursor installer copies skills and agents, tracked in `.pace-mem-files.json`; `pace-mem setup`. Tests in `test/cursor.test.ts`.
- [ ] 5. Verify with `claude plugin validate`, Codex and Gemini CLIs in a scratch HOME; README, project rules; push.
