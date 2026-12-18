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
