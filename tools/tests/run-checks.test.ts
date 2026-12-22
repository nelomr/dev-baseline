import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runChecks } from '../lib/run-checks.ts';
import type { Check } from '../lib/manifest.ts';

const readerOf = (files: Record<string, string>) => {
  const map = new Map(Object.entries(files));
  return (path: string): string | undefined => map.get(path);
};

const sourceOf = (files: Record<string, string>) => {
  const map = new Map(Object.entries(files));
  return (path: string): string => {
    const content = map.get(path);
    if (content === undefined) throw new Error(`unexpected source read: ${path}`);
    return content;
  };
};

const noSource = sourceOf({});
const base = { why: 'because' };

test('returns one result per check, in the same order, preserving ids', () => {
  const checks: Check[] = [
    { ...base, id: 'c-one', kind: 'file-exists', path: 'a' },
    { ...base, id: 'c-two', kind: 'absent', path: 'a' },
    { ...base, id: 'c-three', kind: 'file-exists', path: 'missing' },
  ];
  const results = runChecks(checks, readerOf({ a: 'x' }), noSource);
  assert.deepEqual(
    results.map((r) => [r.id, r.ok]),
    [
      ['c-one', true],
      ['c-two', false],
      ['c-three', false],
    ],
  );
});

test('file-exists: ok iff the file can be read, otherwise detail names the path', () => {
  const [present, missing] = runChecks(
    [
      { ...base, id: 'p', kind: 'file-exists', path: 'here.txt' },
      { ...base, id: 'm', kind: 'file-exists', path: 'gone.txt' },
    ],
    readerOf({ 'here.txt': '' }),
    noSource,
  );
  assert.equal(present?.ok, true);
  assert.equal(missing?.ok, false);
  assert.match(missing?.detail ?? '', /gone\.txt/);
});

test('file-equals: ok only when the content equals the baseline source; a missing file is not ok', () => {
  const results = runChecks(
    [
      { ...base, id: 'same', kind: 'file-equals', path: 't/a', src: 'core/a' },
      { ...base, id: 'diff', kind: 'file-equals', path: 't/b', src: 'core/b' },
      { ...base, id: 'none', kind: 'file-equals', path: 't/c', src: 'core/c' },
    ],
    readerOf({ 't/a': 'one', 't/b': 'two-edited' }),
    sourceOf({ 'core/a': 'one', 'core/b': 'two', 'core/c': 'three' }),
  );
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, false, false],
  );
  assert.match(results[1]?.detail ?? '', /t\/b/);
  assert.match(results[2]?.detail ?? '', /t\/c/);
});

test('json-includes: ok iff the array at the pointer contains every value', () => {
  const file = JSON.stringify({ permissions: { deny: ['a', 'b', 'c'] } });
  const results = runChecks(
    [
      { ...base, id: 'all', kind: 'json-includes', path: 's.json', pointer: '/permissions/deny', values: ['a', 'c'] },
      { ...base, id: 'some', kind: 'json-includes', path: 's.json', pointer: '/permissions/deny', values: ['a', 'zzz'] },
    ],
    readerOf({ 's.json': file }),
    noSource,
  );
  assert.equal(results[0]?.ok, true);
  assert.equal(results[1]?.ok, false);
  assert.match(results[1]?.detail ?? '', /zzz/);
});

test('json-includes: invalid JSON, a missing pointer, a missing file or a non-array is not ok', () => {
  const results = runChecks(
    [
      { ...base, id: 'ok', kind: 'json-includes', path: 'good.json', pointer: '/a', values: ['x'] },
      { ...base, id: 'bad-json', kind: 'json-includes', path: 'bad.json', pointer: '/a', values: ['x'] },
      { ...base, id: 'no-pointer', kind: 'json-includes', path: 'good.json', pointer: '/b/c', values: ['x'] },
      { ...base, id: 'no-file', kind: 'json-includes', path: 'none.json', pointer: '/a', values: ['x'] },
      { ...base, id: 'not-array', kind: 'json-includes', path: 'str.json', pointer: '/a', values: ['x'] },
    ],
    readerOf({ 'good.json': '{"a":["x"]}', 'bad.json': '{"a": [', 'str.json': '{"a":"x"}' }),
    noSource,
  );
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, false, false, false, false],
  );
  for (const failing of results.slice(1)) assert.notEqual(failing.detail, '');
});

test('json-includes: follows RFC 6901 escapes in the pointer', () => {
  const [result] = runChecks(
    [{ ...base, id: 'esc', kind: 'json-includes', path: 's.json', pointer: '/a~1b/c~0d', values: ['x'] }],
    readerOf({ 's.json': JSON.stringify({ 'a/b': { 'c~d': ['x'] } }) }),
    noSource,
  );
  assert.equal(result?.ok, true);
});

test('text-includes: ok iff every value is a substring of the file', () => {
  const results = runChecks(
    [
      { ...base, id: 'all', kind: 'text-includes', path: 'f.md', values: ['alpha', 'gamma'] },
      { ...base, id: 'some', kind: 'text-includes', path: 'f.md', values: ['alpha', 'missing-text'] },
      { ...base, id: 'nofile', kind: 'text-includes', path: 'nope.md', values: ['alpha'] },
    ],
    readerOf({ 'f.md': 'alpha beta gamma' }),
    noSource,
  );
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, false, false],
  );
  assert.match(results[1]?.detail ?? '', /missing-text/);
});

test('max-lines: ok iff the line count is within max; a trailing newline adds no line', () => {
  const results = runChecks(
    [
      { ...base, id: 'trailing', kind: 'max-lines', path: 'two-nl', max: 2 },
      { ...base, id: 'no-trailing', kind: 'max-lines', path: 'two', max: 2 },
      { ...base, id: 'over', kind: 'max-lines', path: 'three-nl', max: 2 },
      { ...base, id: 'nofile', kind: 'max-lines', path: 'nope', max: 2 },
    ],
    readerOf({ 'two-nl': 'a\nb\n', two: 'a\nb', 'three-nl': 'a\nb\nc\n' }),
    noSource,
  );
  assert.deepEqual(
    results.map((r) => r.ok),
    [true, true, false, false],
  );
  assert.notEqual(results[2]?.detail, '');
});

test('absent: ok iff the file does not exist', () => {
  const [gone, present] = runChecks(
    [
      { ...base, id: 'gone', kind: 'absent', path: 'old.txt' },
      { ...base, id: 'present', kind: 'absent', path: 'here.txt' },
    ],
    readerOf({ 'here.txt': 'x' }),
    noSource,
  );
  assert.equal(gone?.ok, true);
  assert.equal(present?.ok, false);
  assert.notEqual(present?.detail, '');
});

const limitOf = (id: string, bound: { max: number } | { min: number }, extract = '^size = (\\S+)'): Check =>
  ({ ...base, id, kind: 'limit', path: 'c.toml', extract, ...bound });

test('limit: max accepts an equal or stricter value and rejects a looser one', () => {
  const okFor = (value: string): boolean | undefined =>
    runChecks([limitOf('l', { max: 600 })], readerOf({ 'c.toml': `size = ${value}\n` }), noSource)[0]?.ok;
  assert.deepEqual(['600', '500', '601'].map(okFor), [true, true, false]);
});

test('limit: min accepts an equal or stricter value and rejects a looser one', () => {
  const okFor = (value: string): boolean | undefined =>
    runChecks([limitOf('l', { min: 90 })], readerOf({ 'c.toml': `size = ${value}\n` }), noSource)[0]?.ok;
  assert.deepEqual(['90', '100', '89'].map(okFor), [true, true, false]);
});

test('limit: no match, a non-number or a missing file is not ok, and a failure names both values', () => {
  const run = (files: Record<string, string>) =>
    runChecks([limitOf('l', { max: 600 })], readerOf(files), noSource)[0];
  assert.equal(run({ 'c.toml': '# size = 5\n' })?.ok, false);
  assert.match(run({ 'c.toml': 'size = big\n' })?.detail ?? '', /has no number/);
  const [empty] = runChecks([limitOf('l', { max: 600 }, '^size = (\\d*)')], readerOf({ 'c.toml': 'size = \n' }), noSource);
  assert.equal(empty?.ok, false);
  assert.equal(run({})?.ok, false);
  assert.match(run({ 'c.toml': 'size = 700\n' })?.detail ?? '', /700.*600/);
});

test('limit: anchors match at any line start and the first match decides', () => {
  const [result] = runChecks(
    [limitOf('l', { max: 600 })],
    readerOf({ 'c.toml': 'other = 1\nsize = 500\nsize = 900\n' }),
    noSource,
  );
  assert.equal(result?.ok, true);
});

test('applies: a check whose probe file is absent is skipped, never evaluated', () => {
  const check: Check = { ...base, id: 'a', kind: 'file-exists', path: 'x', applies: { exists: 'Cargo.toml' } };
  const [skipped] = runChecks([check], readerOf({}), noSource);
  assert.equal(skipped?.skipped, true);
  assert.match(skipped?.detail ?? '', /Cargo\.toml/);
  const [evaluated] = runChecks([check], readerOf({ 'Cargo.toml': '' }), noSource);
  assert.equal(evaluated?.skipped, undefined);
  assert.equal(evaluated?.ok, false);
});

const drift: Check = { id: 'drift', kind: 'openspec-drift', path: 'openspec/config.yaml', why: 'w' };
const withConfig = (path: string): string | undefined => (path === 'openspec/config.yaml' ? 'x' : undefined);

test('openspec-drift: skipped when no command may run', () => {
  assert.deepEqual(runChecks([drift], withConfig, noSource), [
    { id: 'drift', ok: true, detail: 'runs OpenSpec: needs --run', skipped: true },
  ]);
});

test('openspec-drift: judges the report of the dry run', () => {
  const clean = runChecks([drift], withConfig, noSource, { dryRun: () => '{"changes":[],"failures":[]}' });
  assert.deepEqual(clean, [{ id: 'drift', ok: true, detail: '' }]);
  const dirty = runChecks([drift], withConfig, noSource, { dryRun: () => '' });
  assert.deepEqual(dirty, [{ id: 'drift', ok: false, detail: 'openspec gave no readable report' }]);
});

test('openspec-drift: a repo without its config fails and runs nothing', () => {
  const run = (): string => assert.fail('must not run');
  assert.deepEqual(runChecks([drift], () => undefined, noSource, { dryRun: run }), [
    { id: 'drift', ok: false, detail: 'openspec/config.yaml is missing' },
  ]);
});

const contract = { tasks: { leaks: 'sh scripts/leaks.sh' }, slots: { 'hooks.pre-commit': '.githooks/pre-commit' } };
const withBaseline = (files: Record<string, string>, baseline: unknown) =>
  readerOf({ ...files, '.baseline.json': JSON.stringify(baseline) });

test('task: passes when declared as a command or a list of commands', () => {
  const check: Check = { ...base, id: 't', kind: 'task', path: '.baseline.json', name: 'leaks' };
  const verdict = (baseline: unknown) => runChecks([check], withBaseline({}, baseline), noSource)[0];
  assert.equal(verdict({ tasks: { leaks: 'x' } })?.ok, true);
  assert.equal(verdict({ tasks: { leaks: ['x', 'y'] } })?.ok, true);
  for (const tasks of [undefined, null, {}, { leaks: '' }, { leaks: ' ' }, { leaks: [] }, { leaks: ['x', ''] }, { leaks: 3 }]) {
    assert.deepEqual(verdict({ tasks }), { id: 't', ok: false, detail: '.baseline.json declares no task "leaks"' });
  }
  assert.equal(runChecks([check], readerOf({}), noSource)[0]?.ok, false);
  assert.equal(runChecks([check], readerOf({ '.baseline.json': '{' }), noSource)[0]?.ok, false);
});

test('unlessTask: skipped only when the project declares another command', () => {
  const check: Check = { ...base, id: 'l', kind: 'file-equals', path: 'scripts/leaks.sh', src: 's', unlessTask: 'leaks' };
  const run = (tasks: unknown) =>
    runChecks([check], withBaseline({ 'scripts/leaks.sh': 'edited' }, { tasks }), sourceOf({ s: 'original' }), { contract })[0];
  assert.deepEqual(run({ leaks: 'pnpm leaks' }), { id: 'l', ok: true, skipped: true, detail: 'the project runs its own leaks: pnpm leaks' });
  for (const tasks of [{ leaks: 'sh scripts/leaks.sh' }, {}, { leaks: '' }, undefined]) assert.equal(run(tasks)?.ok, false);
});

test('slot: reads the declared path, else the default one', () => {
  const check: Check = { ...base, id: 'h', kind: 'text-includes', path: 'slot:hooks.pre-commit', values: ['gitleaks'] };
  const run = (files: Record<string, string>, slots?: unknown) =>
    runChecks([check], withBaseline(files, { slots }), noSource, { contract })[0];
  assert.equal(run({ '.githooks/pre-commit': 'gitleaks' })?.ok, true);
  assert.equal(run({ '.husky/pre-commit': 'gitleaks' }, { 'hooks.pre-commit': '.husky/pre-commit' })?.ok, true);
  assert.deepEqual(run({ '.githooks/pre-commit': 'gitleaks' }, { 'hooks.pre-commit': 'lefthook.yml' }), {
    id: 'h', ok: false, detail: 'lefthook.yml is missing',
  });
});

const block = (text: string): string => `a\n<!-- baseline:begin x -->${text}<!-- baseline:end x -->\nb\n`;

test('block: equal text passes whatever is outside; edited, missing or unclosed fails', () => {
  const check: Check = { ...base, id: 'b', kind: 'block', path: 'f', src: 's', block: 'x' };
  const ok = (target: string, source = block('rule')): boolean | undefined =>
    runChecks([check], readerOf({ f: target }), sourceOf({ s: source }))[0]?.ok;
  assert.equal(ok(`mine\n${block('rule')}more`), true);
  assert.equal(ok(block('rules')), false);
  assert.equal(ok('rule'), false);
  assert.equal(ok('<!-- baseline:begin x -->rule'), false);
  assert.equal(ok(block('filled'), block('{{GATES}}')), true);
  assert.equal(ok('none', block('{{GATES}}')), false);
  assert.equal(ok('<!-- baseline:begin x -->rule', block('{{GATES}}')), false);
});

test('max-bytes: counts bytes, not characters', () => {
  const check: Check = { ...base, id: 'm', kind: 'max-bytes', path: 'f', max: 4 };
  assert.equal(runChecks([check], readerOf({ f: 'éé' }), noSource)[0]?.ok, true);
  assert.equal(runChecks([check], readerOf({ f: 'ééa' }), noSource)[0]?.ok, false);
});
