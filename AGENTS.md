# pace-mem project rules

- Spec and plan go in `docs/superpowers/specs/` and `docs/superpowers/plans/` before code changes.
- Edit skills and agents in `content/` only, then `npm run build`; `plugin/` and `gemini/` copies are generated and committed.
- Before finishing: `npm run build`, `npm test`, `npm run typecheck`. `test/packages.test.ts` fails when built files or versions drift.
- A version bump touches `package.json`, every manifest, `VERSION` in `src/worker/server.ts` and the MCP server.
- Hooks must exit 0 and never slow a session. Gemini hooks must always print JSON.
- Codex reads `plugin/hooks/hooks.json` too, does not expand `${CLAUDE_PLUGIN_ROOT}` in MCP args (see `plugin/mcp.codex.json`), and Gemini rejects unknown agent frontmatter.
- Never commit secrets.
