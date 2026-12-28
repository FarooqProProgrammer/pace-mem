import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { HOSTS } from '../src/hooks/hosts.js';

const read = (p: string) => readFileSync(p, 'utf8');
const json = (p: string) => JSON.parse(read(p));
const commands = (file: string): string[] =>
  Object.values(json(file).hooks as Record<string, { command?: string; hooks?: { command: string }[] }[]>)
    .flat()
    .flatMap((e) => (e.hooks ? e.hooks.map((h) => h.command) : [e.command!]));

describe('packages', () => {
  const version = json('package.json').version;

  it('carry the package version', () => {
    for (const file of ['plugin/.claude-plugin/plugin.json', 'plugin/.cursor-plugin/plugin.json', 'plugin/.codex-plugin/plugin.json', 'gemini/gemini-extension.json']) {
      expect(json(file).version, file).toBe(version);
    }
    for (const file of ['.claude-plugin/marketplace.json', '.cursor-plugin/marketplace.json']) expect(json(file).metadata.version).toBe(version);
  });

  it('match the shared skills and the built scripts (run `npm run build`)', () => {
    for (const skill of readdirSync('content/skills')) {
      for (const target of ['plugin', 'gemini']) {
        expect(read(`${target}/skills/${skill}/SKILL.md`), `${target} ${skill}`).toBe(read(`content/skills/${skill}/SKILL.md`));
      }
    }
    for (const script of readdirSync('plugin/scripts')) expect(read(`gemini/scripts/${script}`) === read(`plugin/scripts/${script}`), script).toBe(true);
  });

  it('give Gemini agents only the fields it accepts', () => {
    for (const agent of readdirSync('content/agents')) {
      const front = read(`gemini/agents/${agent}`).split('---')[1].trim().split('\n');
      expect(front.map((l) => l.split(':')[0])).toEqual(['name', 'description']);
      expect(read(`plugin/agents/${agent}`)).toBe(read(`content/agents/${agent}`));
    }
  });

  it('call hook events that the adapters know', () => {
    for (const file of ['plugin/hooks/hooks.json', 'plugin/hooks/cursor.json', 'gemini/hooks/hooks.json']) {
      for (const command of commands(file)) {
        const args = command.split('hook.mjs"')[1].trim().split(' ');
        const host = args.length > 1 ? HOSTS[args[0]] : HOSTS.claude;
        expect(host.event(args.at(-1)!), command).toBeDefined();
      }
    }
  });
});
