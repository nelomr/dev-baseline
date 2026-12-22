import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Ownership } from '../lib/manifest.ts';
import { lockOf, planUpgrade } from '../lib/plan-upgrade.ts';
import { unionOf } from '../lib/union.ts';
import { upgradeBaseline } from '../lib/upgrade-baseline.ts';
import { isOlder } from '../lib/version.ts';

const hash = (content: string): string => `#${content}`;
const block = (id: string, text: string): string => `<!-- baseline:begin ${id} -->\n${text}\n<!-- baseline:end ${id} -->\n`;

// What happens to one file: `before` is what the baseline wrote last time, if it did.
function step(own: Ownership, before: string | undefined, current: string | undefined, next: string, link = false): [string, string] {
  const lock = before === undefined ? {} : lockOf({ writes: [{ dest: 'f', content: before, own }], hash });
  const plan = planUpgrade({ writes: [{ dest: 'f', content: next, own }], lock, read: () => current, isManual: () => link, hash });
  assert.deepEqual(plan.lock, lockOf({ writes: [{ dest: 'f', content: next, own }], hash }));
  return [plan.actions[0]?.kind ?? '', plan.actions[0]?.content ?? ''];
}

test('managed: updated when untouched, proposed when both changed, kept when only the project did', () => {
  assert.deepEqual(step('managed', 'v1', 'v1', 'v2'), ['update', 'v2']);
  assert.deepEqual(step('managed', 'v1', 'mine', 'v2'), ['propose', 'v2']);
  assert.equal(step('managed', 'v1', 'mine', 'v1')[0], 'keep');
  assert.equal(step('managed', 'v1', 'v2', 'v2')[0], 'same');
});

test('without a lock what exists is proposed and what is missing is created', () => {
  assert.equal(step('managed', undefined, 'mine', 'v2')[0], 'propose');
  assert.deepEqual(step('managed', undefined, undefined, 'v2'), ['create', 'v2']);
});

test('a file the project deleted stays deleted, and a link is never written through', () => {
  for (const own of ['managed', 'seed', 'blocks', 'union'] as const) assert.equal(step(own, 'v1', undefined, 'v2')[0], 'deleted');
  assert.equal(step('managed', 'v1', 'v1', 'v2', true)[0], 'manual');
  assert.equal(step('managed', undefined, undefined, 'v2', true)[0], 'manual');
  assert.equal(step('managed', 'v1', 'v2', 'v2', true)[0], 'same');
});

test('seed: created once and never touched again', () => {
  assert.equal(step('seed', undefined, undefined, 'v2')[0], 'create');
  assert.equal(step('seed', 'v1', 'v1', 'v2')[0], 'keep');
  assert.equal(step('seed', undefined, 'mine', 'v2')[0], 'keep');
});

test('blocks: only untouched blocks change, and the text around them stays', () => {
  const doc = (a: string, b: string): string => `# mine\n${block('a', a)}between\n${block('b', b)}tail\n`;
  assert.deepEqual(step('blocks', doc('1', '1'), doc('1', '1').replace('tail', 'more'), doc('2', '1')), ['update', doc('2', '1').replace('tail', 'more')]);
  assert.equal(step('blocks', doc('1', '1'), doc('mine', '1'), doc('1', '1'))[0], 'keep');
});

test('blocks: an edited block makes one proposal with every change; a missing one is added at the end', () => {
  const doc = (a: string, b: string): string => `${block('a', a)}${block('b', b)}`;
  assert.deepEqual(step('blocks', doc('1', '1'), doc('mine', '1'), doc('2', '2')), ['propose', doc('2', '2')]);
  assert.deepEqual(step('blocks', undefined, '# mine\n', block('a', '1')), ['propose', `# mine\n\n${block('a', '1')}`]);
});

test('union: untouched is replaced; changed gets what it lacks; unreadable is proposed', () => {
  assert.deepEqual(step('union', '{"a":["x"]}', '{"a":["x"]}', '{"a":["y"]}'), ['update', '{"a":["y"]}']);
  const [kind, content] = step('union', '{"a":["x"]}', '{"a":["mine"],"n":1}', '{"a":["x","y"],"n":2,"o":{"p":3}}');
  assert.equal(kind, 'update');
  assert.deepEqual(JSON.parse(content), { a: ['mine', 'x', 'y'], n: 1, o: { p: 3 } });
  assert.equal(step('union', undefined, '{ "a": ["y", "x"] }', '{"a":["x"]}')[0], 'keep');
  assert.equal(step('union', undefined, '{ // comment\n}', '{"a":["x"]}')[0], 'propose');
});

test('union of lines: only missing lines, before the ones of the project, which win', () => {
  assert.equal(unionOf('!.env.example\n.env', '# secrets\n.env\n\n.env.*\n!.env.example\n'), '.env.*\n!.env.example\n.env');
  assert.equal(unionOf('mine\n.env\n', '# secrets\n.env\n'), 'mine\n.env\n');
});

test('orphans: files that left the baseline and are still there', () => {
  const plan = planUpgrade({ writes: [], lock: { old: '1', gone: '2', 'old#a': '3' }, read: (p) => (p === 'gone' ? undefined : 'x'), isManual: () => false, hash });
  assert.deepEqual(plan.orphans, ['old']);
});

test('.baseline.json: the version moves, missing keys come in, what the human wrote stays', () => {
  const next = { version: '2.0.0', modules: ['core', 'node-ts'], tasks: { test: 'a', leaks: 'b' }, slots: { h: 'p' }, risk: { default: 'standard', areas: {} } };
  const own = { version: '1.0.0', profiles: ['core'], tasks: { test: 'mine' }, waivers: [{ policy: 'x' }] };
  const { content, added } = upgradeBaseline(own, next);
  assert.deepEqual(JSON.parse(content), { ...next, tasks: { test: 'mine', leaks: 'b' }, waivers: own.waivers });
  assert.deepEqual(added, ['tasks.leaks', 'slots.h', 'risk']);
  const risk = { default: 'low', areas: {} };
  assert.deepEqual((JSON.parse(upgradeBaseline({ ...next, risk }, next).content) as { risk: unknown }).risk, risk);
  assert.deepEqual(JSON.parse(upgradeBaseline(undefined, next).content), next);
});

test('versions compare as numbers', () => {
  assert.deepEqual([['0.9.0', '0.10.0'], ['0.10.0', '0.9.0'], ['1.0.0', '1.0.0'], ['1.0.0', '0.9.9']].map(([a, b]) => isOlder(a ?? '', b ?? '')), [true, false, false, false]);
});
