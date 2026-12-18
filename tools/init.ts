// CLI: node tools/init.ts <target-dir> --name <name> --profiles <p1,p2> [--context "<text>"]
// Assembly only: argument parsing, filesystem I/O and printing. Logic lives in tools/lib.

import { existsSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Manifest } from './lib/manifest.ts';
import { planInit } from './lib/plan-init.ts';
import type { InitPlan } from './lib/plan-init.ts';
import { resolveProfiles } from './lib/profiles.ts';

const root = resolve(import.meta.dirname, '..');
const defaultContext = 'TODO(human): describe the project in a few lines.';
const usage =
  'usage: node tools/init.ts <target-dir> --name <project-name> --profiles <p1,p2,...> [--context "<text>"]';

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: 'string' },
    profiles: { type: 'string' },
    context: { type: 'string' },
  },
});
const targetArg = positionals[0];
if (targetArg === undefined || flags.name === undefined || flags.profiles === undefined) {
  console.error(usage);
  process.exit(2);
}
const target = resolve(targetArg);

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const requested = ['core', ...flags.profiles.split(',').filter((p) => p !== '')];
const profiles = resolveProfiles(manifest, requested);
const plan = planInit({
  manifest,
  profiles,
  values: { PROJECT_NAME: flags.name, PROJECT_CONTEXT: flags.context ?? defaultContext },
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

function pathExists(path: string): boolean {
  try {
    lstatSync(path);
    return true;
  } catch {
    return false;
  }
}

function sourceModeOf(dest: string): number | undefined {
  const entries = Object.values(manifest.profiles).flatMap((p) => p.files);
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
  console.log(`  profiles: ${profiles.join(', ')}`);
  console.log(`  files written: ${done.writes.length}`);
  console.log(`  links created: ${done.links.length}`);
  console.log('Next steps:');
  console.log('  1. git init (in the target)');
  console.log('  2. pnpm install');
  console.log('  3. fill the TODO(human) markers: grep -rn "TODO(human)" .');
}
