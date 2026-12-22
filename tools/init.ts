// CLI: node tools/init.ts <target-dir> --name <name> --modules <m1,m2> [--context "<text>"] [--presets <dir>]
// Assembly only: argument parsing, filesystem I/O and printing. Logic lives in tools/lib.

import { spawnSync } from 'node:child_process';
import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { withAgents } from './lib/detect.ts';
import type { Manifest } from './lib/manifest.ts';
import { resolveModules } from './lib/modules.ts';
import { planInit } from './lib/plan-init.ts';
import type { InitPlan } from './lib/plan-init.ts';
import { orExit } from './or-exit.ts';
import { folderSource, repoSource } from './lib/presets.ts';

const root = resolve(import.meta.dirname, '..');
const defaultContext = 'TODO(human): describe the project in a few lines.';
const usage =
  'usage: node tools/init.ts <target-dir> --name <project-name> --modules <m1,m2,...> [--context "<text>"] [--presets <dir>]';

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    modules: { type: 'string' },
    // The name of --modules before 0.5.
    profiles: { type: 'string' },
    context: { type: 'string' },
    // Links the presets from a local folder instead of GitHub: for tests and work offline.
    presets: { type: 'string' },
  },
});
const targetArg = positionals[0];
const chosen = flags.modules ?? flags.profiles;
if (targetArg === undefined || flags.name === undefined || chosen === undefined) {
  console.error(usage);
  process.exit(2);
}
const target = resolve(targetArg);

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const requested = chosen.split(',').filter((name) => name !== '');
// Every agent the baseline supports, unless some are named.
const modules = orExit(() => resolveModules(manifest, withAgents(manifest, requested, Object.keys(manifest.modules))));
const plan = planInit({
  manifest,
  modules,
  values: {
    PROJECT_NAME: flags.name,
    PROJECT_CONTEXT: flags.context ?? defaultContext,
    PRESETS_SOURCE: flags.presets === undefined ? publishedPresets() : folderSource(resolve(flags.presets)),
  },
  readSource: (path) => readFileSync(join(root, path), 'utf8'),
  targetHas: (path) => existsSync(join(target, path)),
});
const linkConflicts = plan.links.map((l) => l.path).filter((p) => pathExists(join(target, p)));
const conflicts = [...plan.conflicts, ...linkConflicts];

if (conflicts.length > 0) {
  console.error('Refusing to write: these paths already exist in the target:');
  for (const conflict of conflicts) console.error(`  ${conflict}`);
  process.exit(1);
}

apply(plan);
report(plan);

// Consumers download the presets from GitHub, so only a published commit can be linked.
function publishedPresets(): string {
  const paths = ['--', 'presets', 'schemas'];
  const unpublished = git(['status', '--porcelain', ...paths]) + git(['diff', '--name-only', 'origin/main', ...paths]);
  if (unpublished !== '') {
    console.error('Refusing to link the OpenSpec presets: presets/ or schemas/ differ from origin/main.');
    console.error('Push them (or git pull) first, or link a local folder with --presets <dir>.');
    process.exit(1);
  }
  return repoSource(manifest.openspec.presets, git(['log', '-1', '--format=%H', 'origin/main', ...paths]).trim());
}

function git(args: string[]): string {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (run.status === 0) return run.stdout;
  console.error(`Cannot find the published OpenSpec presets: git ${args[0]} failed. ${run.stderr ?? ''}`.trim());
  console.error('Run init from a git clone of dev-baseline, or link a local folder with --presets <dir>.');
  process.exit(1);
}

function pathExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function sourceModeOf(dest: string): number | undefined {
  const entries = Object.values(manifest.modules).flatMap((m) => m.files);
  const entry = entries.find((f) => f.dest === dest);
  if (entry === undefined || entry.mode !== 'copy') return undefined;
  return statSync(join(root, entry.src)).mode & 0o777;
}

function apply(toWrite: InitPlan): void {
  mkdirSync(target, { recursive: true });
  for (const { dest, content } of toWrite.writes) {
    const path = join(target, dest);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, content, { mode: sourceModeOf(dest) ?? 0o644 });
  }
  for (const link of toWrite.links) {
    const path = join(target, link.path);
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(link.target, path);
  }
}

function report(done: InitPlan): void {
  console.log(`Initialised ${target}`);
  console.log(`  modules: ${modules.join(', ')}`);
  console.log(`  files written: ${done.writes.length}`);
  console.log(`  links created: ${done.links.length}`);
  console.log('Next steps:');
  const node = done.writes.some((w) => w.dest === 'package.json');
  console.log('  1. git init (in the target)');
  console.log(`  2. ${node ? 'pnpm install (also turns the git hooks on)' : 'git config core.hooksPath .githooks (turns the git hooks on)'}`);
  console.log(`  3. node tools/skills.ts ${target} (installs the OpenSpec skills)`);
  console.log('  4. fill the TODO(human) markers: grep -rn "TODO(human)" .');
}
