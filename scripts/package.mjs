// Copies the shared skills and agents from content/ into each agent's package,
// and assembles the self-contained Gemini CLI extension in gemini/.
import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

/** Gemini CLI rejects agent files with fields it does not know. */
function geminiAgent(markdown) {
  return markdown.replace(/^---\n([\s\S]*?)\n---/, (_, front) => {
    const kept = front.split('\n').filter((line) => /^(name|description):/.test(line));
    return `---\n${kept.join('\n')}\n---`;
  });
}

function fresh(dir) {
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
}

export function buildPackages() {
  for (const target of ['plugin', 'gemini']) {
    fresh(`${target}/skills`);
    cpSync('content/skills', `${target}/skills`, { recursive: true });
  }
  fresh('plugin/agents');
  fresh('gemini/agents');
  for (const file of readdirSync('content/agents')) {
    const agent = readFileSync(`content/agents/${file}`, 'utf8');
    writeFileSync(`plugin/agents/${file}`, agent);
    writeFileSync(`gemini/agents/${file}`, geminiAgent(agent));
  }
  cpSync('content/instructions.md', 'plugin/instructions.md');
  cpSync('content/instructions.md', 'gemini/GEMINI.md');
  fresh('gemini/scripts');
  cpSync('plugin/scripts', 'gemini/scripts', { recursive: true });
}
