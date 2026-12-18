import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mergeSettings } from '../lib/settings.ts';
import type { Settings } from '../lib/settings.ts';

function deepFreeze<T>(value: T): T {
  if (value !== null && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}

test('unions permission arrays: base order first, then new fragment entries, no duplicates', () => {
  const base: Settings = { permissions: { deny: ['a', 'b'], ask: ['q1'], allow: ['w1'] } };
  const fragment: Settings = {
    permissions: { deny: ['b', 'c'], ask: ['q2', 'q1'], allow: ['w2', 'w1', 'w2'] },
  };
  const merged = mergeSettings(base, fragment);
  assert.deepEqual(merged.permissions, {
    deny: ['a', 'b', 'c'],
    ask: ['q1', 'q2'],
    allow: ['w1', 'w2'],
  });
});

test('adds a permission array the base does not have', () => {
  const merged = mergeSettings({ permissions: { deny: ['a'] } }, { permissions: { allow: ['x'] } });
  assert.deepEqual(merged.permissions, { deny: ['a'], allow: ['x'] });
});

test('merges env objects: fragment adds keys, base keys are kept', () => {
  const merged = mergeSettings({ env: { A: '1' } }, { env: { B: '2' } });
  assert.deepEqual(merged.env, { A: '1', B: '2' });
});

test('keeps other base keys unchanged and does not mutate its inputs', () => {
  const hooks = { PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'x' }] }] };
  const base = deepFreeze<Settings>({ hooks, permissions: { deny: ['a'] } });
  const fragment = deepFreeze<Settings>({ permissions: { deny: ['b'] }, env: { K: 'v' } });
  const merged = mergeSettings(base, fragment);
  assert.deepEqual(merged.hooks, hooks);
  assert.deepEqual(merged.permissions, { deny: ['a', 'b'] });
  assert.deepEqual(merged.env, { K: 'v' });
  assert.deepEqual(base, { hooks, permissions: { deny: ['a'] } });
  assert.deepEqual(fragment, { permissions: { deny: ['b'] }, env: { K: 'v' } });
});
