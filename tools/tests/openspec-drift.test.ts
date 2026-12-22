import { test } from 'node:test';
import assert from 'node:assert/strict';
import { driftOf } from '../lib/openspec-drift.ts';

const report = (changes: unknown, failures: unknown = []): string => JSON.stringify({ changes, notes: [], failures });

test('no pending change is no drift', () => {
  assert.deepEqual(driftOf(report([])), { ok: true, detail: '' });
});

test('changes outside the repository are ignored: the home folder and absolute paths', () => {
  const changes = [
    { path: '~/.config/openspec/config.json', action: 'add' },
    { path: '/tmp/xdg/openspec/config.json', action: 'add' },
  ];
  assert.equal(driftOf(report(changes)).ok, true);
});

test('pending changes in the repository fail, each with its action and path', () => {
  const changes = [
    { path: '.agents/skills/openspec/SKILL.md', action: 'update' },
    { path: '~/.config/openspec/config.json', action: 'add' },
    { path: '.claude/skills/openspec-explore', action: 'delete' },
  ];
  assert.deepEqual(driftOf(report(changes)), {
    ok: false,
    detail: 'pending: update .agents/skills/openspec/SKILL.md, delete .claude/skills/openspec-explore',
  });
});

test('a failure reported by OpenSpec fails even with no pending change', () => {
  assert.deepEqual(driftOf(report([], [{ message: 'boom' }])), {
    ok: false,
    detail: 'openspec reported failures: [{"message":"boom"}]',
  });
});

for (const [name, text] of [
  ['empty output', ''],
  ['text that is not JSON', 'Error: boom'],
  ['null', 'null'],
  ['no changes field', '{"failures":[]}'],
  ['no failures field', '{"changes":[]}'],
  ['a change without a path', '{"changes":[{"action":"add"}],"failures":[]}'],
  ['a null change', '{"changes":[null],"failures":[]}'],
] as const) {
  test(`an unreadable report fails: ${name}`, () => {
    assert.deepEqual(driftOf(text), { ok: false, detail: 'openspec gave no readable report' });
  });
}
