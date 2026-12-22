// CLI: node tools/check.ts <target-dir> [--modules <m1,m2,...>] [--run] [--report]
// Assembly only: argument parsing, filesystem reads and printing. Logic lives in tools/lib.

import { existsSync, globSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { detectModules, withAgents } from './lib/detect.ts';
import type { Manifest } from './lib/manifest.ts';
import { resolveModules } from './lib/modules.ts';
import { tasksOf } from './lib/tasks.ts';
import { orExit } from './or-exit.ts';
import { runOpenspec } from './run-openspec.ts';
import { renderReport } from './lib/report.ts';
import { runChecks } from './lib/run-checks.ts';
import { applyWaivers } from './lib/waivers.ts';

const root = resolve(import.meta.dirname, '..');
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { modules: { type: 'string' }, profiles: { type: 'string' }, run: { type: 'boolean' }, report: { type: 'boolean' } },
});
const targetArg = positionals[0];
if (targetArg === undefined) {
  console.error('usage: node tools/check.ts <target-dir> [--modules <m1,m2,...>] [--run] [--report]');
  process.exit(2);
}
const target = resolve(targetArg);

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const targetBaseline = readJson(join(target, '.baseline.json')) as
  | { version?: string; modules?: string[]; profiles?: string[]; waivers?: unknown }
  | undefined;
const detected = detectModules(manifest, (path) => existsSync(join(target, path)));
// `profiles` is the name of `modules` before 0.5.
const named = (flags.modules ?? flags.profiles)?.split(',').filter((name) => name !== '') ?? targetBaseline?.modules ?? targetBaseline?.profiles;
const names = orExit(() => resolveModules(manifest, withAgents(manifest, named ?? detected, detected)));
const modules = names.flatMap((name) => manifest.modules[name] ?? []);

const read = (path: string): string | undefined => readText(join(target, path));
const readSource = (path: string): string => readFileSync(join(root, path), 'utf8');
const checks = modules.flatMap((module) => module.checks);
const contract = { tasks: tasksOf(modules), slots: manifest.slots };
const matches = (pattern: string): boolean => globSync(pattern, { cwd: target, exclude: ['**/node_modules', '**/target'] }).length > 0;
// The pinned CLI from npm, never the target's own binary: checking a repo must not run its code.
const dryRun = (): string => runOpenspec(manifest.openspec.version, ['update', target, '--dry-run', '--json']).stdout;
const outcomes = applyWaivers({
  results: runChecks(checks, read, readSource, { contract, matches, ...(flags.run ? { dryRun } : {}) }),
  waivers: targetBaseline?.waivers,
  knownIds: Object.values(manifest.modules).flatMap((m) => m.checks.map((c) => c.id)),
  today: localDate(new Date()),
});
const count = (status: string): number => outcomes.filter((o) => o.status === status).length;

if (flags.report) {
  const { version, enforcement } = manifest;
  process.stdout.write(renderReport({ version, modules: names, outcomes, checks, enforcement }));
} else {
  printLines();
}
process.exitCode = count('FAIL') > 0 ? 1 : 0;

function printLines(): void {
  for (const { id, status, detail } of outcomes) {
    const why = status === 'FAIL' ? checks.find((c) => c.id === id)?.why : undefined;
    console.log(`${status} ${id}${detail === '' ? '' : `: ${detail}`}${why === undefined ? '' : ` (why: ${why})`}`);
  }
  console.log(`Modules${named === undefined ? ' (detected)' : ''}: ${names.join(', ')}`);
  console.log(
    `${count('PASS')} passed, ${count('FAIL')} failed, ${count('WAIVED')} waived, ${count('SKIP')} skipped ` +
      `(baseline ${manifest.version}, target baseline ${targetBaseline?.version ?? 'none'})`,
  );
}

function localDate(date: Date): string {
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function readText(path: string): string | undefined {
  try {
    return readFileSync(path, 'utf8');
  } catch {
    return undefined;
  }
}

function readJson(path: string): unknown {
  const text = readText(path);
  return text === undefined ? undefined : JSON.parse(text);
}
