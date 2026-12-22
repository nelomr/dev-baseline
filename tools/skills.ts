// CLI: node tools/skills.ts <target-dir> [--agents claude,codex,antigravity] (default: those of `.baseline.json`)
// Installs the OpenSpec skills with the pinned CLI (downloaded by npx). Assembly only.

import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Manifest } from './lib/manifest.ts';
import { AGENTS, parseAgents, profileConfig } from './lib/openspec-cli.ts';
import { orExit } from './or-exit.ts';
import { runOpenspec } from './run-openspec.ts';

const root = resolve(import.meta.dirname, '..');
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { agents: { type: 'string' } },
});
const targetArg = positionals[0];
if (targetArg === undefined) {
  console.error('usage: node tools/skills.ts <target-dir> [--agents claude,codex,antigravity]');
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const tools = orExit(() => parseAgents(flags.agents ?? declaredAgents(resolve(targetArg)))).join(',');
const args = ['init', resolve(targetArg), '--tools', tools, '--scope', 'project', '--no-animation'];
const run = runOpenspec(manifest.openspec.version, args, { config: profileConfig() });
process.stdout.write(run.stdout);
process.stderr.write(run.stderr);
process.exit(run.code ?? 1);

function declaredAgents(target: string): string {
  const path = join(target, '.baseline.json');
  const modules = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as { modules?: string[] }).modules : undefined;
  return AGENTS.filter((agent) => modules?.includes(agent)).join(',') || 'claude';
}
