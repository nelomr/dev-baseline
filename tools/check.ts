// CLI: node tools/check.ts <target-dir> [--profiles <p1,p2,...>]
// Assembly only: argument parsing, filesystem reads and printing. Logic lives in tools/lib.

import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import type { Manifest } from './lib/manifest.ts';
import { resolveProfiles } from './lib/profiles.ts';
import { runChecks } from './lib/run-checks.ts';

const root = resolve(import.meta.dirname, '..');
const { values: flags, positionals } = parseArgs({
  allowPositionals: true,
  options: { profiles: { type: 'string' } },
});
const targetArg = positionals[0];
if (targetArg === undefined) {
  console.error('usage: node tools/check.ts <target-dir> [--profiles <p1,p2,...>]');
  process.exit(2);
}
const target = resolve(targetArg);

const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
const targetBaseline = readJson(join(target, '.baseline.json')) as
  | { version?: string; profiles?: string[] }
  | undefined;
const requested = flags.profiles?.split(',') ?? targetBaseline?.profiles ?? ['core'];
const profiles = resolveProfiles(manifest, ['core', ...requested.filter((p) => p !== '')]);

const read = (path: string): string | undefined => readText(join(target, path));
const readSource = (path: string): string => readFileSync(join(root, path), 'utf8');
const checks = profiles.flatMap((name) => manifest.profiles[name]?.checks ?? []);
const results = runChecks(checks, read, readSource);
const failed = results.filter((r) => !r.ok);

for (const result of results) {
  const check = checks.find((c) => c.id === result.id);
  console.log(result.ok ? `PASS ${result.id}` : `FAIL ${result.id}: ${result.detail} (why: ${check?.why})`);
}
console.log(
  `${results.length - failed.length} passed, ${failed.length} failed ` +
    `(baseline ${manifest.version}, target baseline ${targetBaseline?.version ?? 'none'})`,
);
process.exit(failed.length > 0 ? 1 : 0);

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
