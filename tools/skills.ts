// CLI: node tools/skills.ts <target-dir> [--agents claude,codex,antigravity]
// Installs the OpenSpec skills with the pinned CLI (downloaded by npx). Assembly only.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Manifest } from './lib/manifest.ts';
import { parseAgents, profileConfig } from './lib/openspec-cli.ts';
import { orExit } from './or-exit.ts';
import { runOpenspec } from './run-openspec.ts';

const root = resolve(import.meta.dirname, '..');
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { agents: { type: 'string', default: 'claude' } },
});
const targetArg = positionals[0];
if (targetArg === undefined) {
  console.error('usage: node tools/skills.ts <target-dir> [--agents claude,codex,antigravity]');
  process.exit(2);
}

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const tools = orExit(() => parseAgents(flags.agents)).join(',');
const args = ['init', resolve(targetArg), '--tools', tools, '--scope', 'project', '--no-animation'];
const run = runOpenspec(manifest.openspec.version, args, { config: profileConfig() });
process.stdout.write(run.stdout);
process.stderr.write(run.stderr);
process.exit(run.code ?? 1);
