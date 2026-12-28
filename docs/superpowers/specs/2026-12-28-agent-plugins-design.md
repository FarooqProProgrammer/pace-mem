# pace-mem for more agents: skills, agents, hooks, packages

## Intent
Install pace-mem easily in Claude Code, Cursor and other agents, and do more with memory once it is there.
Today hooks record nothing durable: the agent has to remember to save, there is one skill and no agents,
and only Claude Code has a plugin package.

## Goals
- Skills: `mem-search` (kept), `mem-recall`, `mem-save`, `mem-handoff`, `mem-review`.
- Agents: `memory-researcher` (searches history, returns a short answer), `memory-curator` (writes memories).
- A save reminder: after files were edited and nothing was saved since, ask the agent once.
- Packages for Claude Code, Cursor, Codex and Gemini CLI; a printed MCP snippet and instructions for others.
- Fix the Linux-failing Windows path test, and saves without a project landing under `default`.

## Non-goals
General coding skills; publishing to any marketplace; removing the unused compression code
(`processor.ts`, `llm.ts`, `prompts.ts`) or the now-inert "Ignored tools" setting.

## Approaches
1. **Shared source, generated packages (picked).** Skills and agents live once in `content/`; the build writes each
   package. More build code; copies cannot drift.
2. Hand-written folder per agent. Quicker to start; every change is made several times.
3. Extend the Cursor installer only. Copies files into editor settings; no marketplace listing.

## Design
- `plugin/` serves Claude Code, Cursor and Codex: `.claude-plugin/` (Codex reads it too, and its hooks
  file, setting `CLAUDE_PLUGIN_ROOT`), plus `.cursor-plugin/plugin.json` pointing at `hooks/cursor.json` and
  `mcp.cursor.json`. Root `.cursor-plugin/marketplace.json`.
- `gemini/` is a committed, self-contained extension (Gemini copies only that folder, and its hooks file name
  collides with Claude's). Cost: about 2.2 MB of duplicated bundles.
- The Cursor installer also copies skills and agents into `.cursor/skills` and `.cursor/agents`, never
  overwriting a same-named file it did not write, and uninstall removes only its own.
- Reminder: post-tool hooks match file-edit tools only. The stop hook asks the worker whether this session edited
  files after the last save for its project and after the last reminder's save window: at most one reminder until
  something is saved. Reply per host: Claude Code and Codex `decision: block`; Cursor `followup_message`
  (completed turns, first loop only); Gemini `decision: deny`. Never when the host says it is already continuing.
  Claude Code before compaction also gets an instruction to carry unsaved learnings into the summary.
  Setting `saveReminder` (default on).
- `pace-mem setup` prints the MCP snippet and memory instructions for other agents.

## Verification
Unit and worker tests; `claude plugin validate`; install into real Codex and Gemini CLIs in a scratch home.
Cursor cannot be run here: its package is built from the public `cursor/plugins` repo and stays unverified,
as do `.cursor/skills` and `.cursor/agents` (cursor.com is blocked from the build environment).
