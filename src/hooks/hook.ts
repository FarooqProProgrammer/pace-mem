/**
 * Hook entry point, hook JSON on stdin:
 *   node hook.mjs <event>                 Claude Code and Codex (session-start, prompt, post-tool, stop, pre-compact, session-end)
 *   node hook.mjs gemini <geminiEvent>    Gemini CLI (SessionStart, BeforeAgent, AfterTool, AfterAgent, SessionEnd)
 *   node hook.mjs cursor <cursorHookName> Cursor (sessionStart, beforeSubmitPrompt, postToolUse, stop, sessionEnd)
 *
 * Hooks must never break or slow down the user's session, so every path ends
 * in exit 0 with valid output, and calls to the worker are short and fire-and-forget.
 */
import { DISABLE_ENV, EDIT_TOOLS, projectFromCwd } from '../shared/config.js';
import { ensureWorker, isHealthy, request } from '../shared/worker-client.js';
import { HOSTS, claudeCode, type Host, type MemEvent, type MemInput } from './hosts.js';

const REMINDER =
  'pace-mem: files changed in this session and nothing has been saved since. If you decided or learned something a future session ' +
  'should know, call save_memory (and save_summary after a substantial request), then finish. If nothing is worth keeping, just finish.';
const BEFORE_COMPACT =
  'pace-mem: in the summary, list the decisions, fixes and discoveries from this session that were not yet saved, ' +
  'and say that they should be saved with the pace-mem save_memory tool.';

async function readStdin(): Promise<Record<string, unknown>> {
  const chunks: Buffer[] = [];
  for await (const c of process.stdin) chunks.push(c as Buffer);
  const text = Buffer.concat(chunks).toString('utf8');
  return text.trim() ? JSON.parse(text) : {};
}

async function send(path: string, body: unknown): Promise<Record<string, unknown> | undefined> {
  // If the worker died mid-session, bring it back for the next event.
  if (!(await isHealthy(300))) {
    if (!(await ensureWorker(3000))) return;
  }
  try {
    const res = await request(path, { body, timeoutMs: 2000 });
    return res.ok ? ((await res.json()) as Record<string, unknown>) : undefined;
  } catch {
    return;
  }
}

/** Runs one event; returns the text to give the agent, if any. */
async function run(event: MemEvent, i: MemInput, host: Host): Promise<string | undefined> {
  if (event === 'session-start') {
    if (!(await ensureWorker())) return;
    const project = projectFromCwd(i.cwd);
    const res = await request(`/api/context?project=${encodeURIComponent(project)}`, { timeoutMs: 5000 });
    return res.ok ? (await res.text()) || undefined : undefined;
  }
  if (!i.session_id) return;
  const session = { session_id: i.session_id, cwd: i.cwd };
  switch (event) {
    case 'prompt':
      return void (await send('/api/sessions/prompt', { ...session, prompt: i.prompt }));
    case 'post-tool':
      if (!i.tool_name || host.isOwnTool(i.tool_name) || !EDIT_TOOLS.test(i.tool_name)) return;
      return void (await send('/api/events', { ...session, tool_name: i.tool_name }));
    case 'stop':
      if (i.continuing) return;
      return (await send('/api/sessions/stop', session))?.remind ? REMINDER : undefined;
    case 'pre-compact':
      // Codex accepts only JSON here and gives a hook no way to instruct the summary.
      if (i.codex) return;
      return (await send('/api/sessions/compact', session))?.unsaved ? BEFORE_COMPACT : undefined;
    case 'session-end':
      return void (await send('/api/sessions/end', session));
  }
}

async function main(): Promise<string> {
  const args = process.argv.slice(2);
  const host = HOSTS[args[0]] && args.length > 1 ? HOSTS[args.shift()!] : claudeCode;
  const event = host.event(args[0] ?? '');
  if (!event) return '';
  let context: string | undefined;
  try {
    // The worker's own `claude -p` calls run with this set; never record them.
    if (process.env[DISABLE_ENV] !== '1') context = await run(event, host.normalize(await readStdin()), host);
  } catch (err) {
    if (process.env.PACE_MEM_DEBUG) process.stderr.write(`pace-mem hook: ${(err as Error)?.stack ?? err}\n`);
  }
  return host.reply(event, context);
}

// Exit only after stdout flushes: a pipe write can be cut off by an immediate exit.
main()
  .catch(() => '')
  .then((out) => (out ? process.stdout.write(out, () => process.exit(0)) : process.exit(0)));
