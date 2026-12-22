// CLI: node tools/check.ts <target-dir> [--profiles <p1,p2,...>] [--run]
// Assembly only: argument parsing, filesystem reads and printing. Logic lives in tools/lib.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Manifest } from './lib/manifest.ts';
import { resolveProfiles } from './lib/profiles.ts';
import { runOpenspec } from './run-openspec.ts';
import { runChecks } from './lib/run-checks.ts';
import { applyWaivers } from './lib/waivers.ts';

const root = resolve(import.meta.dirname, '..');
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { profiles: { type: 'string' }, run: { type: 'boolean' } },
});
const targetArg = positionals[0];
if (targetArg === undefined) {
  console.error('usage: node tools/check.ts <target-dir> [--profiles <p1,p2,...>] [--run]');
  process.exit(2);
}
const target = resolve(targetArg);

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const targetBaseline = readJson(join(target, '.baseline.json')) as
  | { version?: string; profiles?: string[]; waivers?: unknown }
  | undefined;
const requested = flags.profiles?.split(',') ?? targetBaseline?.profiles ?? ['core'];
const profiles = resolveProfiles(manifest, ['core', ...requested.filter((p) => p !== '')]);

const read = (path: string): string | undefined => readText(join(target, path));
const readSource = (path: string): string => readFileSync(join(root, path), 'utf8');
const checks = profiles.flatMap((name) => manifest.profiles[name]?.checks ?? []);
// The pinned CLI from npm, never the target's own binary: checking a repo must not run its code.
const dryRun = (): string => runOpenspec(manifest.openspec.version, ['update', target, '--dry-run', '--json']).stdout;
const outcomes = applyWaivers({
  results: runChecks(checks, read, readSource, flags.run ? dryRun : undefined),
  waivers: targetBaseline?.waivers,
  knownIds: Object.values(manifest.profiles).flatMap((p) => p.checks.map((c) => c.id)),
  today: localDate(new Date()),
});
const count = (status: string): number => outcomes.filter((o) => o.status === status).length;

for (const { id, status, detail } of outcomes) {
  const why = status === 'FAIL' ? checks.find((c) => c.id === id)?.why : undefined;
  console.log(`${status} ${id}${detail === '' ? '' : `: ${detail}`}${why === undefined ? '' : ` (why: ${why})`}`);
}
console.log(
  `${count('PASS')} passed, ${count('FAIL')} failed, ${count('WAIVED')} waived, ${count('SKIP')} skipped ` +
    `(baseline ${manifest.version}, target baseline ${targetBaseline?.version ?? 'none'})`,
);
process.exit(count('FAIL') > 0 ? 1 : 0);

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
