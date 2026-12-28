import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { AddressInfo } from 'node:net';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Store } from '../src/db/store.js';
import { Processor } from '../src/worker/processor.js';
import { createWorkerServer } from '../src/worker/server.js';
import { DEFAULTS } from '../src/shared/config.js';
import { claudeCode, cursor, gemini } from '../src/hooks/hosts.js';

const settings = { ...DEFAULTS };
let store: Store;
let server: ReturnType<typeof createWorkerServer>;
let base: string;

beforeAll(async () => {
  store = new Store(':memory:');
  const processor = new Processor(store, { generate: async () => { throw new Error('unused'); } }, settings);
  server = createWorkerServer(store, processor, settings);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  store.close();
});

const post = async (path: string, body: unknown) =>
  (await fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })).json();

const edit = (session: string, cwd: string, tool = 'Edit') => post('/api/events', { session_id: session, cwd, tool_name: tool });
const stop = (session: string, cwd: string) => post('/api/sessions/stop', { session_id: session, cwd });
const compact = (session: string, cwd: string) => post('/api/sessions/compact', { session_id: session, cwd });
const tick = () => new Promise((r) => setTimeout(r, 5));

describe('save reminder', () => {
  it('stays quiet when nothing was edited', async () => {
    await edit('s0', '/w/a', 'Read');
    expect(await stop('s0', '/w/a')).toEqual({ remind: false });
  });

  it('reminds once after edits, then not again until something was saved', async () => {
    await edit('s1', '/w/b');
    expect(await compact('s1', '/w/b')).toEqual({ unsaved: true });
    expect(await stop('s1', '/w/b')).toEqual({ remind: true });
    await edit('s1', '/w/b', 'apply_patch');
    expect(await stop('s1', '/w/b')).toEqual({ remind: false });

    await tick();
    await post('/api/memory/save', { text: 'chose sqlite', project: 'b' });
    expect(await compact('s1', '/w/b')).toEqual({ unsaved: false });
    expect(await stop('s1', '/w/b')).toEqual({ remind: false });

    await tick();
    await edit('s1', '/w/b', 'write_file');
    expect(await stop('s1', '/w/b')).toEqual({ remind: true });
  });

  it('counts a saved summary as a save', async () => {
    await edit('s2', '/w/c', 'Write');
    await tick();
    await post('/api/memory/summary', { completed: 'done', project: 'c' });
    expect(await stop('s2', '/w/c')).toEqual({ remind: false });
  });

  it('can be switched off', async () => {
    settings.saveReminder = false;
    await edit('s3', '/w/d');
    expect(await stop('s3', '/w/d')).toEqual({ remind: false });
    settings.saveReminder = true;
  });
});

describe('host replies', () => {
  it('asks each host to continue in its own format', () => {
    expect(JSON.parse(claudeCode.reply('stop', 'save it'))).toEqual({ decision: 'block', reason: 'save it' });
    expect(claudeCode.reply('stop')).toBe('');
    expect(claudeCode.reply('pre-compact', 'keep it')).toBe('keep it');
    expect(JSON.parse(cursor.reply('stop', 'save it'))).toEqual({ followup_message: 'save it' });
    expect(JSON.parse(cursor.reply('stop'))).toEqual({});
    expect(JSON.parse(gemini.reply('stop', 'save it'))).toEqual({ decision: 'deny', reason: 'save it' });
    expect(JSON.parse(gemini.reply('stop'))).toEqual({});
    expect(JSON.parse(gemini.reply('session-start', 'ctx'))).toEqual({
      hookSpecificOutput: { hookEventName: 'SessionStart', additionalContext: 'ctx' },
    });
  });

  it('knows when the host is already continuing', () => {
    expect(claudeCode.normalize({ stop_hook_active: true }).continuing).toBe(true);
    expect(gemini.normalize({ stop_hook_active: true }).continuing).toBe(true);
    expect(claudeCode.normalize({}).continuing).toBe(false);
    expect(cursor.normalize({ status: 'completed', loop_count: 0 }).continuing).toBe(false);
    expect(cursor.normalize({ status: 'completed', loop_count: 1 }).continuing).toBe(true);
    expect(cursor.normalize({ status: 'aborted', loop_count: 0 }).continuing).toBe(true);
    expect(claudeCode.normalize({ turn_id: 't1' }).codex).toBe(true);
  });

  it('maps Gemini event names', () => {
    expect(['SessionStart', 'BeforeAgent', 'AfterTool', 'AfterAgent', 'SessionEnd'].map((e) => gemini.event(e))).toEqual([
      'session-start',
      'prompt',
      'post-tool',
      'stop',
      'session-end',
    ]);
  });
});

describe('hook process', () => {
  it('gives Gemini JSON even when the worker cannot be reached', async () => {
    // hook.mjs looks for worker.mjs beside itself; a bare copy has none, so no worker can start.
    const dir = mkdtempSync(join(tmpdir(), 'pace-mem-hook-'));
    execFileSync('npx', ['esbuild', 'src/hooks/hook.ts', '--bundle', '--platform=node', '--format=esm', `--outfile=${dir}/hook.mjs`, '--log-level=error']);
    for (const event of ['SessionStart', 'AfterAgent']) {
      const run = promisify(execFile)('node', [`${dir}/hook.mjs`, 'gemini', event], {
        env: { ...process.env, PACE_MEM_DATA_DIR: dir, PACE_MEM_PORT: '1' },
      });
      run.child.stdin!.end('{"session_id":"g","cwd":"/w/g"}');
      expect(JSON.parse((await run).stdout)).toEqual({});
    }
  }, 30_000);
});

describe('deleting a project', () => {
  it('works when a session in it has edits', async () => {
    await edit('s9', '/w/gone');
    expect(store.deleteProject('gone')).toBe(0);
  });
});
