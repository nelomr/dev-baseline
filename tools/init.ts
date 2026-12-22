// CLI: node tools/init.ts <target-dir> --name <name> --modules <m1,m2> [--context "<text>"] [--presets <dir>]
// Assembly only: argument parsing, filesystem I/O and printing. Logic lives in tools/lib.

import { existsSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { withAgents } from './lib/detect.ts';
import { formatJson } from './lib/format-json.ts';
import { resolveModules } from './lib/modules.ts';
import { planInit } from './lib/plan-init.ts';
import type { InitPlan } from './lib/plan-init.ts';
import { lockOf } from './lib/plan-upgrade.ts';
import { orExit } from './or-exit.ts';
import { hash, isBlocked, linkIn, LOCK, pathExists, presetsSource, readManifest, readSource, writeTo } from './target.ts';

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

const manifest = readManifest();
const requested = chosen.split(',').filter((name) => name !== '');
// Every agent the baseline supports, unless some are named.
const modules = orExit(() => resolveModules(manifest, withAgents(manifest, requested, Object.keys(manifest.modules))));
const plan = planInit({
  manifest,
  modules,
  values: {
    PROJECT_NAME: flags.name,
    PROJECT_CONTEXT: flags.context ?? defaultContext,
    PRESETS_SOURCE: presetsSource(manifest, flags.presets),
  },
  readSource,
  targetHas: (path) => existsSync(join(target, path)) || isBlocked(target, path),
});
const linkConflicts = plan.links.map((l) => l.path).filter((p) => pathExists(join(target, p)) || isBlocked(target, p));
const conflicts = [...plan.conflicts, ...linkConflicts, ...(pathExists(join(target, LOCK)) ? [LOCK] : [])];

if (conflicts.length > 0) {
  console.error('Refusing to write: these paths already exist in the target:');
  for (const conflict of conflicts) console.error(`  ${conflict}`);
  console.error('To adopt the baseline in an existing repository, use tools/upgrade.ts.');
  process.exit(1);
}

apply(plan);
report(plan);

function apply(toWrite: InitPlan): void {
  mkdirSync(target, { recursive: true });
  for (const { dest, content } of toWrite.writes) writeTo(target, dest, content, manifest);
  for (const link of toWrite.links) linkIn(target, link);
  const files = lockOf({ writes: toWrite.writes.filter((w) => w.dest !== '.baseline.json'), hash });
  writeTo(target, LOCK, formatJson({ version: manifest.version, name: flags.name, files }), manifest);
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
