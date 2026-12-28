#!/usr/bin/env node
import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);

// src/shared/config.ts
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, join, resolve } from "node:path";
var DEFAULT_SKIP_TOOLS = [
  "TodoWrite",
  "TodoRead",
  "TaskCreate",
  "TaskUpdate",
  "TaskList",
  "TaskGet",
  "TaskOutput",
  "AskUserQuestion",
  "ExitPlanMode",
  "EnterPlanMode",
  "ToolSearch",
  "ListMcpResourcesTool",
  "ScheduleWakeup"
];
var DEFAULTS = {
  port: 37800,
  provider: "claude-cli",
  model: "claude-opus-5-5",
  effort: "low",
  batchSize: 15,
  batchDelaySeconds: 4,
  contextObservations: 40,
  contextSummaries: 3,
  redactSecrets: true,
  saveReminder: true,
  skipTools: DEFAULT_SKIP_TOOLS,
  maxPayloadBytes: 16e3
};
function dataDir() {
  const dir = process.env.PACE_MEM_DATA_DIR || join(homedir(), ".pace-mem");
  if (!existsSync(dir)) mkdirSync(dir, { recursive: true });
  return dir;
}
var paths = {
  db: () => join(dataDir(), "pace-mem.db"),
  settings: () => join(dataDir(), "settings.json"),
  pid: () => join(dataDir(), "worker.pid"),
  log: () => join(dataDir(), "worker.log")
};
var cached;
function loadSettings() {
  if (cached) return cached;
  let file = {};
  try {
    if (existsSync(paths.settings())) file = JSON.parse(readFileSync(paths.settings(), "utf8"));
  } catch {
  }
  const env = process.env;
  cached = {
    ...DEFAULTS,
    ...file,
    ...env.PACE_MEM_PORT ? { port: Number(env.PACE_MEM_PORT) } : {},
    ...env.PACE_MEM_PROVIDER ? { provider: env.PACE_MEM_PROVIDER } : {},
    ...env.PACE_MEM_MODEL ? { model: env.PACE_MEM_MODEL } : {}
  };
  return cached;
}
function workerUrl(path = "") {
  return `http://127.0.0.1:${loadSettings().port}${path}`;
}
var EDIT_TOOLS = /^(Edit|Write|MultiEdit|NotebookEdit|StrReplace|Delete|apply_patch|replace|write_file)$/;
function projectFromCwd(cwd) {
  if (!cwd) return "default";
  return basename(cwd.replace(/[\\/]+$/, "")) || "default";
}
var DISABLE_ENV = "PACE_MEM_DISABLED";

// src/shared/worker-client.ts
import { spawn } from "node:child_process";
import { openSync } from "node:fs";
import { fileURLToPath } from "node:url";
async function request(path, init = {}) {
  return fetch(workerUrl(path), {
    method: init.method ?? (init.body === void 0 ? "GET" : "POST"),
    headers: init.body === void 0 ? void 0 : { "content-type": "application/json" },
    body: init.body === void 0 ? void 0 : JSON.stringify(init.body),
    signal: AbortSignal.timeout(init.timeoutMs ?? 5e3)
  });
}
async function isHealthy(timeoutMs = 1e3) {
  try {
    return (await request("/api/health", { timeoutMs })).ok;
  } catch {
    return false;
  }
}
function workerScript() {
  return fileURLToPath(new URL("./worker.mjs", import.meta.url));
}
function spawnWorker() {
  const out = openSync(paths.log(), "a");
  const child = spawn(process.execPath, [workerScript()], {
    detached: true,
    stdio: ["ignore", out, out],
    windowsHide: true
  });
  child.unref();
}
async function ensureWorker(waitMs = 8e3) {
  if (await isHealthy()) return true;
  spawnWorker();
  const deadline = Date.now() + waitMs;
  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, 200));
    if (await isHealthy(500)) return true;
  }
  return false;
}

// src/hooks/hosts.ts
var str = (v) => typeof v === "string" && v ? v : void 0;
var sessionStartOutput = (context) => JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: context } });
var claudeCode = {
  event: (name) => ["session-start", "prompt", "post-tool", "stop", "pre-compact", "session-end"].find((e) => e === name),
  normalize: (raw) => ({
    session_id: str(raw.session_id),
    cwd: str(raw.cwd),
    prompt: str(raw.prompt),
    tool_name: str(raw.tool_name),
    tool_input: raw.tool_input,
    tool_response: raw.tool_response,
    tool_use_id: str(raw.tool_use_id),
    continuing: raw.stop_hook_active === true,
    codex: str(raw.turn_id) !== void 0
  }),
  reply: (event, context) => {
    if (!context) return "";
    if (event === "session-start") return sessionStartOutput(context);
    if (event === "stop") return JSON.stringify({ decision: "block", reason: context });
    return event === "pre-compact" ? context : "";
  },
  isOwnTool: (name) => name.includes("pace-mem")
};
var CURSOR_EVENTS = {
  sessionStart: "session-start",
  beforeSubmitPrompt: "prompt",
  postToolUse: "post-tool",
  stop: "stop",
  sessionEnd: "session-end"
};
var OWN_MCP_TOOLS = /* @__PURE__ */ new Set([
  "MCP:search",
  "MCP:timeline",
  "MCP:get_observations",
  "MCP:save_memory",
  "MCP:save_summary"
]);
var cursor = {
  event: (name) => CURSOR_EVENTS[name],
  normalize: (raw) => {
    const roots = Array.isArray(raw.workspace_roots) ? raw.workspace_roots.filter((r) => typeof r === "string") : [];
    return {
      // conversation_id is on every agent hook; session_id only on session hooks.
      session_id: str(raw.conversation_id) ?? str(raw.session_id),
      // The workspace root, not the tool's cwd, so a `cd` into a subfolder stays in the same project.
      cwd: roots[0] ?? str(process.env.CURSOR_PROJECT_DIR) ?? str(raw.cwd),
      prompt: str(raw.prompt),
      tool_name: str(raw.tool_name),
      tool_input: raw.tool_input,
      tool_response: raw.tool_output,
      tool_use_id: str(raw.tool_use_id),
      // Only a completed turn that no hook has continued yet may get a follow-up.
      continuing: raw.status !== void 0 && (raw.status !== "completed" || Number(raw.loop_count) > 0)
    };
  },
  // Cursor parses stdout as JSON for every hook, so always print an object.
  reply: (event, context) => {
    if (event === "session-start") return JSON.stringify(context ? { additional_context: context } : {});
    if (event === "prompt") return JSON.stringify({ continue: true });
    if (event === "stop" && context) return JSON.stringify({ followup_message: context });
    return "{}";
  },
  isOwnTool: (name) => OWN_MCP_TOOLS.has(name) || name.includes("pace-mem")
};
var GEMINI_EVENTS = {
  SessionStart: "session-start",
  BeforeAgent: "prompt",
  AfterTool: "post-tool",
  AfterAgent: "stop",
  SessionEnd: "session-end"
};
var gemini = {
  event: (name) => GEMINI_EVENTS[name],
  normalize: (raw) => claudeCode.normalize(raw),
  // Gemini requires JSON on stdout.
  reply: (event, context) => {
    if (context && event === "session-start") return sessionStartOutput(context);
    if (context && event === "stop") return JSON.stringify({ decision: "deny", reason: context });
    return "{}";
  },
  // Gemini names MCP tools `mcp_<server>_<tool>`.
  isOwnTool: (name) => name.includes("pace-mem")
};
var HOSTS = { claude: claudeCode, cursor, gemini };

// src/hooks/hook.ts
var REMINDER = "pace-mem: files changed in this session and nothing has been saved since. If you decided or learned something a future session should know, call save_memory (and save_summary after a substantial request), then finish. If nothing is worth keeping, just finish.";
var BEFORE_COMPACT = "pace-mem: in the summary, list the decisions, fixes and discoveries from this session that were not yet saved, and say that they should be saved with the pace-mem save_memory tool.";
async function readStdin() {
  const chunks = [];
  for await (const c of process.stdin) chunks.push(c);
  const text = Buffer.concat(chunks).toString("utf8");
  return text.trim() ? JSON.parse(text) : {};
}
async function send(path, body) {
  if (!await isHealthy(300)) {
    if (!await ensureWorker(3e3)) return;
  }
  try {
    const res = await request(path, { body, timeoutMs: 2e3 });
    return res.ok ? await res.json() : void 0;
  } catch {
    return;
  }
}
async function run(event, i, host) {
  if (event === "session-start") {
    if (!await ensureWorker()) return;
    const project = projectFromCwd(i.cwd);
    const res = await request(`/api/context?project=${encodeURIComponent(project)}`, { timeoutMs: 5e3 });
    return res.ok ? await res.text() || void 0 : void 0;
  }
  if (!i.session_id) return;
  const session = { session_id: i.session_id, cwd: i.cwd };
  switch (event) {
    case "prompt":
      return void await send("/api/sessions/prompt", { ...session, prompt: i.prompt });
    case "post-tool":
      if (!i.tool_name || host.isOwnTool(i.tool_name) || !EDIT_TOOLS.test(i.tool_name)) return;
      return void await send("/api/events", { ...session, tool_name: i.tool_name });
    case "stop":
      if (i.continuing) return;
      return (await send("/api/sessions/stop", session))?.remind ? REMINDER : void 0;
    case "pre-compact":
      if (i.codex) return;
      return (await send("/api/sessions/compact", session))?.unsaved ? BEFORE_COMPACT : void 0;
    case "session-end":
      return void await send("/api/sessions/end", session);
  }
}
async function main() {
  const args = process.argv.slice(2);
  const host = HOSTS[args[0]] && args.length > 1 ? HOSTS[args.shift()] : claudeCode;
  const event = host.event(args[0] ?? "");
  if (!event) return "";
  let context;
  try {
    if (process.env[DISABLE_ENV] !== "1") context = await run(event, host.normalize(await readStdin()), host);
  } catch (err) {
    if (process.env.PACE_MEM_DEBUG) process.stderr.write(`pace-mem hook: ${err?.stack ?? err}
`);
  }
  return host.reply(event, context);
}
main().catch(() => "").then((out) => out ? process.stdout.write(out, () => process.exit(0)) : process.exit(0));
