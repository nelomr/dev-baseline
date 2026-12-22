// CLI: node tools/upgrade.ts <target-dir> [--write] [--modules <m1,m2>] [--name <name>] [--presets <dir>]
// Brings a repository to this version of the baseline, or adopts it for the first time. Without --write it only
// prints what it would do. Assembly only: logic lives in tools/lib.

import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { detectModules, withAgents } from './lib/detect.ts';
import { formatJson } from './lib/format-json.ts';
import { resolveModules } from './lib/modules.ts';
import { planInit } from './lib/plan-init.ts';
import { planUpgrade } from './lib/plan-upgrade.ts';
import type { Action, Kind } from './lib/plan-upgrade.ts';
import type { Tasks } from './lib/tasks.ts';
import { upgradeBaseline } from './lib/upgrade-baseline.ts';
import { isOlder } from './lib/version.ts';
import { orExit } from './or-exit.ts';
import { hash, isBlocked, linkIn, LOCK, pathExists, presetsSource, readManifest, readSource, writeTo } from './target.ts';

const PATCH = '.baseline-upgrade.patch';
const BASELINE = '.baseline.json';

const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { write: { type: 'boolean' }, modules: { type: 'string' }, name: { type: 'string' }, presets: { type: 'string' } },
});
if (positionals[0] === undefined || statSync(positionals[0], { throwIfNoEntry: false })?.isDirectory() !== true) {
  console.error('usage: node tools/upgrade.ts <existing-dir> [--write] [--modules <m1,m2,...>] [--name <project-name>]');
  process.exit(2);
}
const target = realpathSync(resolve(positionals[0]));
const inside = spawnSync('git', ['-C', target, 'rev-parse', '--show-prefix'], { encoding: 'utf8' });
if (inside.status === 0 && inside.stdout.trim() !== '') {
  stop(`${target} is a folder of a git repository: run this on its root, where the git hooks and the agents look.`);
}
const manifest = readManifest();
const own = readJson(BASELINE) as { version?: string; modules?: string[]; profiles?: string[]; tasks?: Tasks } | undefined;
const lock = readJson(LOCK) as { version: string; name?: string; files: Record<string, string> } | undefined;
const from = own?.version;
const name = flags.name ?? lock?.name ?? basename(target);
if (from !== undefined && isOlder(manifest.version, from)) {
  stop(`${target} uses baseline ${from}, newer than this checkout (${manifest.version}): git pull first.`);
}
if (flags.write && pathExists(join(target, PATCH))) {
  stop(`${PATCH} is still there from the last upgrade: apply what you want from it and delete it first.`);
}

for (const path of [BASELINE, LOCK, PATCH]) {
  if (isManual(path)) stop(`${path} must be a plain text file, not a link or a folder.`);
}

const detected = detectModules(manifest, (path) => existsSync(join(target, path)));
const named = flags.modules?.split(',').filter((name) => name !== '') ?? own?.modules ?? own?.profiles ?? detected;
const modules = orExit(() => resolveModules(manifest, withAgents(manifest, named, detected)));
const next = planInit({
  manifest,
  modules,
  values: {
    PROJECT_NAME: name,
    PROJECT_CONTEXT: 'TODO(human): describe the project in a few lines.',
    // An existing config keeps its link: `openspec preset update` moves it.
    PRESETS_SOURCE: existsSync(join(target, 'openspec/config.yaml')) ? '' : presetsSource(manifest, flags.presets),
  },
  readSource,
  targetHas: () => false,
  ...(own?.tasks === undefined ? {} : { tasks: own.tasks }),
});
const proposedBaseline = JSON.parse(next.writes.find((w) => w.dest === BASELINE)?.content ?? '{}') as Record<string, unknown>;
const baseline = upgradeBaseline(own, proposedBaseline);
const plan = planUpgrade({
  writes: next.writes.filter((w) => w.dest !== BASELINE),
  lock: lock?.files ?? {},
  read: readText,
  isManual,
  hash,
});
const links = next.links.filter((link) => !pathExists(join(target, link.path)) && !isBlocked(target, link.path));
const patch = patchOf(plan.actions.filter((a) => a.kind === 'propose'));

report();
if (flags.write) write();
else console.log('\nNothing was written. Run it again with --write.');

function report(): void {
  console.log(`${target}: baseline ${from ?? 'none'} -> ${manifest.version}${lock === undefined ? ' (no lock: nothing that exists is overwritten)' : ''}`);
  console.log(`Modules: ${modules.join(', ')}`);
  const title: [Kind, string][] = [
    ['create', 'Create'],
    ['update', 'Update (as the baseline left it, or only adding what is missing)'],
    ['propose', `Changed by the project: the baseline's version goes to ${PATCH}`],
    ['manual', 'Compare by hand: a symbolic link, a folder in its place, a file in the place of its folder, or not UTF-8 text'],
    ['deleted', 'Deleted by the project: left out'],
  ];
  for (const [kind, text] of title) list(text, plan.actions.filter((a) => a.kind === kind).map((a) => a.path));
  list('Links to create', links.map((l) => l.path));
  list('No longer in the baseline: delete them if nothing uses them', plan.orphans);
  list(`Added to ${BASELINE}: check that each command exists`, baseline.added);
}

function list(text: string, paths: readonly string[]): void {
  if (paths.length > 0) console.log(`\n${text}:\n${paths.map((p) => `  ${p}`).join('\n')}`);
}

function write(): void {
    for (const { path, kind, content } of plan.actions) {
    if (kind === 'create' || kind === 'update') writeTo(target, path, content, manifest);
  }
  for (const link of links) linkIn(target, link);
  writeFileSync(join(target, BASELINE), baseline.content);
  if (patch !== '') writeFileSync(join(target, PATCH), patch);
  // Last: an upgrade that stops half way is done again in full.
  writeFileSync(join(target, LOCK), formatJson({ version: manifest.version, name, files: plan.lock }));
  console.log('\nWritten. Next steps:');
  if (patch !== '') console.log(`  - review ${PATCH}: git apply ${PATCH} takes it whole; then delete it`);
  console.log(`  - node tools/skills.ts ${target} (the OpenSpec skills)`);
  console.log(`  - node tools/check.ts ${target} --report`);
}

// One patch with every proposal, made by git from two temporary folders.
function patchOf(proposals: readonly Action[]): string {
  if (proposals.length === 0) return '';
  const dir = mkdtempSync(join(tmpdir(), 'baseline-upgrade-'));
  try {
    for (const { path, content } of proposals) {
      put(join(dir, 'a', path), readText(path) ?? '');
      put(join(dir, 'b', path), content);
    }
    const args = ['-c', 'core.quotePath=false', 'diff', '--no-index', '--no-prefix', '--no-color', '--no-ext-diff', 'a', 'b'];
    const run = spawnSync('git', args, { cwd: dir, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
    if (run.status !== 1) stop(`git diff failed: ${run.stderr}`);
    return run.stdout;
  } finally {
    rmSync(dir, { recursive: true });
  }
}

function put(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, content);
  chmodSync(path, 0o644);
}

// Undefined too when it is not a file of UTF-8 text, which `isManual` reports.
function readText(path: string): string | undefined {
  const full = join(target, path);
  return isFile(full) ? decode(readFileSync(full)) : undefined;
}

function isManual(path: string): boolean {
  return isBlocked(target, path) || (isFile(join(target, path)) && readText(path) === undefined);
}

function isFile(path: string): boolean {
  return statSync(path, { throwIfNoEntry: false })?.isFile() === true;
}

function decode(bytes: Uint8Array): string | undefined {
  try {
    return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
  } catch {
    return undefined;
  }
}

function readJson(path: string): unknown {
  const text = readText(path);
  return text === undefined ? undefined : orExit(() => JSON.parse(text) as unknown);
}

function stop(message: string): never {
  console.error(message);
  process.exit(1);
}
