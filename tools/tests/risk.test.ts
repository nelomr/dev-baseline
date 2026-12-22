import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Check } from '../lib/manifest.ts';
import { areasOf, problemsOf } from '../lib/risk.ts';
import { runChecks } from '../lib/run-checks.ts';

const matches = (pattern: string): boolean => pattern.startsWith('src/');
const map = (area: unknown, name = 'pay') => ({ default: 'low', areas: { [name]: area } });

test('a valid map has no problem, whatever an exclusion matches', () => {
  assert.deepEqual(problemsOf({ default: 'standard', areas: {} }, matches), []);
  assert.deepEqual(problemsOf(map({ tier: 'critical', paths: ['src/pay/**', '!src/pay/x.ts', '!gone.ts'] }), matches), []);
});

for (const [what, risk, problem] of [
  ['no map', undefined, /no `risk` map/],
  ['a list', [], /no `risk` map/],
  ['an unknown default', { default: 'high', areas: {} }, /default tier/],
  ['no areas', { default: 'low' }, /`risk\.areas`/],
  ['an unknown tier', map({ tier: 'high', paths: ['src/a'] }), /area "pay": its tier/],
  ['no paths', map({ tier: 'low', paths: [] }), /it has no paths/],
  ['only exclusions', map({ tier: 'low', paths: ['!src/a'] }), /it has no paths/],
  ['a path that is not text', map({ tier: 'low', paths: ['src/a', 1] }), /it has no paths/],
  ['a path that matches nothing', map({ tier: 'low', paths: ['src/a', 'lib/b'] }), /lib\/b matches no file/],
  ['a path outside', map({ tier: 'low', paths: ['src/../../b'] }), /not a path of the repository/],
  ['an absolute path', map({ tier: 'low', paths: ['src/a', '!/etc'] }), /not a path of the repository/],
  ['a comma, which Stryker splits', map({ tier: 'low', paths: ['src/a,src/b'] }), /not a path of the repository/],
  ['a name that is not a plain word', map({ tier: 'low', paths: ['src/a'] }, 'a b'), /its name/],
] as const) {
  test(`one problem: ${what}`, () => {
    const problems = problemsOf(risk, matches);
    assert.equal(problems.length, 1, problems.join());
    assert.match(problems[0] ?? '', problem);
  });
}

test('areas by tier', () => {
  assert.deepEqual(areasOf(map({ tier: 'critical' }), 'critical'), ['pay']);
  assert.deepEqual(areasOf(map({ tier: 'low' }), 'critical'), []);
  assert.deepEqual(areasOf(undefined, 'critical'), []);
});

test('mutate: with a critical area, every command takes the area', () => {
  const check: Check = { id: 'm', why: '', kind: 'risk', rule: 'mutate', path: '.baseline.json', applies: { tier: 'critical' } };
  const run = (tier: string, mutate?: unknown) => {
    const file = JSON.stringify({ risk: map({ tier, paths: ['src/a'] }), tasks: { mutate } });
    return runChecks([check], () => file, () => '')[0];
  };
  assert.equal(run('critical', ['a {area}', 'b {area}'])?.ok, true);
  assert.equal(run('critical', ['a {area}', 'b'])?.ok, false);
  assert.equal(run('critical')?.ok, false);
  assert.equal(run('standard')?.skipped, true);
});
