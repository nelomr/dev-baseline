import { test } from 'node:test';
import assert from 'node:assert/strict';
import { idsOf, Repo } from './repo.ts';

const NODE = 'node-ts';
const RUST = 'rust';
const CI = 'node-ts,ci';

for (const [name, profiles, skipped] of [
  ['node-ts-min', NODE, []],
  ['rust-min', RUST, ['core.gitignore-node']],
  ['polyglot', 'node-ts,rust,ci,frontend', []],
] as const) {
  test(`${name}: a repo written by init passes every check`, (t) => {
    const run = new Repo(t, profiles).check();
    assert.equal(run.code, 0, run.output);
    assert.deepEqual(run.lines('FAIL'), []);
    assert.deepEqual(idsOf(run.lines('SKIP')), skipped);
  });
}

test('stricter: tighter limits pass without a waiver', (t) => {
  const repo = new Repo(t, 'node-ts,rust');
  repo.replace('vite.config.ts', '{ max: 600,', '{ max: 500,');
  repo.replace('vite.config.ts', 'complexity: ["error", 8]', 'complexity: ["error", 6]');
  repo.replace('clippy.toml', 'too-many-lines-threshold = 60', 'too-many-lines-threshold = 40');
  const run = repo.check();
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.lines('WAIVED'), []);
});

const loosened: [id: string, path: string, from: string, to: string][] = [
  ['node-ts.lint-limits.complexity', 'vite.config.ts', 'complexity: ["error", 8]', 'complexity: ["error", 9]'],
  ['node-ts.lint-limits.max-depth', 'vite.config.ts', '"max-depth": ["error", 2]', '"max-depth": ["error", 3]'],
  ['node-ts.lint-limits.max-lines', 'vite.config.ts', '{ max: 600,', '{ max: 601,'],
  ['node-ts.lint-limits.max-statements', 'vite.config.ts', '["error", 25]', '["error", 26]'],
  ['node-ts.lint-limits.max-params', 'vite.config.ts', '"max-params": ["error", 5]', '"max-params": ["error", 6]'],
  [
    'node-ts.lint-limits.max-nested-callbacks',
    'vite.config.ts',
    '"max-nested-callbacks": ["error", 3]',
    '"max-nested-callbacks": ["error", 4]',
  ],
  ['node-ts.stryker', 'stryker.config.mjs', 'break: 100', 'break: 99'],
  ['rust.clippy-limits.cognitive-complexity', 'clippy.toml', 'complexity-threshold = 8', 'complexity-threshold = 9'],
  ['rust.clippy-limits.too-many-lines', 'clippy.toml', 'lines-threshold = 60', 'lines-threshold = 61'],
  ['rust.clippy-limits.too-many-arguments', 'clippy.toml', 'arguments-threshold = 5', 'arguments-threshold = 6'],
  ['core.gitignore-node', '.gitignore', 'node_modules', 'elsewhere'],
  ['core.settings-deny-edit', '.claude/settings.json', '"Edit(/.baseline.json)"', '"Edit(/other.json)"'],
  ['core.gitleaks-config', '.gitleaks.toml', 'useDefault = true', 'useDefault = false'],
  ['core.hook-commit-msg', '.vite-hooks/commit-msg', 'commitlint', 'true'],
];

for (const [id, path, from, to] of loosened) {
  test(`seeded failure: ${id}`, (t) => {
    const repo = new Repo(t, 'node-ts,rust');
    repo.replace(path, from, to);
    const run = repo.check();
    assert.equal(run.code, 1);
    assert.deepEqual(idsOf(run.lines('FAIL')), [id]);
  });
}

test('seeded failure: a missing file fails its own check', (t) => {
  const repo = new Repo(t, CI);
  repo.remove('scripts/mutate.ts');
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['node-ts.mutate-script']);
});

function daysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const waiver = { policy: 'node-ts.mutate-script', reason: 'no mutation runs here', owner: 'human' };

test('waived: a valid waiver is printed with its reason and the check exits 0', (t) => {
  const repo = new Repo(t, NODE);
  repo.remove('scripts/mutate.ts');
  repo.waive({ ...waiver, date: daysFromNow(-10), review_by: daysFromNow(100) });
  const run = repo.check();
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.lines('WAIVED'), ['WAIVED node-ts.mutate-script: no mutation runs here']);
});

test('waiver-expired: the check and its waiver both fail', (t) => {
  const repo = new Repo(t, NODE);
  repo.remove('scripts/mutate.ts');
  repo.waive({ ...waiver, date: daysFromNow(-100), review_by: daysFromNow(-1) });
  const run = repo.check();
  assert.equal(run.code, 1);
  assert.deepEqual(idsOf(run.lines('FAIL')), ['node-ts.mutate-script', 'waiver:node-ts.mutate-script']);
});
