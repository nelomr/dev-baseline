import { test } from 'node:test';
import assert from 'node:assert/strict';
import { applyWaivers } from '../lib/waivers.ts';

const today = '2026-12-22';
const waiver = {
  policy: 'ci.knope',
  reason: 'keeps changesets',
  owner: 'human',
  date: '2026-12-18',
  review_by: '2027-06-18',
};
const failing = { id: 'ci.knope', ok: false, detail: 'knope.toml is missing' };
const knownIds = ['ci.knope', 'ci.leaks'];
const run = (waivers: unknown, results = [failing], day = today) =>
  applyWaivers({ results, waivers, knownIds, today: day }).map((o) => [o.id, o.status]);
const rejected = [
  ['ci.knope', 'FAIL'],
  ['waiver:ci.knope', 'FAIL'],
];

test('maps results to PASS, FAIL and SKIP when there are no waivers', () => {
  const results = [
    { id: 'a', ok: true, detail: '' },
    { id: 'b', ok: false, detail: 'd' },
    { id: 'c', ok: true, detail: 'n/a', skipped: true as const },
  ];
  assert.deepEqual(run(undefined, results), [['a', 'PASS'], ['b', 'FAIL'], ['c', 'SKIP']]);
});

test('a valid waiver turns only its own failure into WAIVED with the reason', () => {
  const other = { id: 'ci.leaks', ok: false, detail: 'd' };
  assert.deepEqual(run([waiver], [failing, other]), [['ci.knope', 'WAIVED'], ['ci.leaks', 'FAIL']]);
  const [outcome] = applyWaivers({ results: [failing], waivers: [waiver], knownIds, today });
  assert.equal(outcome?.detail, 'keeps changesets');
});

test('a waiver leaves a passing or skipped check as it is', () => {
  assert.deepEqual(run([waiver], [{ ...failing, ok: true }]), [['ci.knope', 'PASS']]);
  assert.deepEqual(run([waiver], [{ ...failing, ok: true, skipped: true } as never]), [['ci.knope', 'SKIP']]);
});

test('a waiver holds through its review_by day and fails the day after', () => {
  assert.deepEqual(run([waiver], [failing], '2027-06-18'), [['ci.knope', 'WAIVED']]);
  assert.deepEqual(run([waiver], [failing], '2027-06-19'), rejected);
});

test('review_by is at most six calendar months after date', () => {
  assert.deepEqual(run([{ ...waiver, review_by: '2027-06-19' }]), rejected);
  const monthEnd = { ...waiver, date: '2026-08-31' };
  assert.deepEqual(run([{ ...monthEnd, review_by: '2027-02-28' }]), [['ci.knope', 'WAIVED']]);
  assert.deepEqual(run([{ ...monthEnd, review_by: '2027-03-01' }]), rejected);
});

test('a date in the future is rejected: it would stretch the six months', () => {
  assert.deepEqual(run([{ ...waiver, date: '2026-12-23' }]), rejected);
  assert.deepEqual(run([{ ...waiver, date: today }]), [['ci.knope', 'WAIVED']]);
});

test('a missing or empty field, a malformed date or a non-human owner is rejected', () => {
  for (const field of ['reason', 'owner', 'date', 'review_by']) {
    assert.deepEqual(run([{ ...waiver, [field]: undefined }]), rejected, `${field} missing`);
    assert.deepEqual(run([{ ...waiver, [field]: ' ' }]), rejected, `${field} blank`);
  }
  assert.deepEqual(run([{ ...waiver, owner: 'agent' }]), rejected);
  assert.deepEqual(run([{ ...waiver, review_by: '2027-02-30' }]), rejected);
  assert.deepEqual(run([{ ...waiver, review_by: '18/06/2027' }]), rejected);
});

test('an unknown policy, a nameless waiver or a non-array fails on its own', () => {
  assert.deepEqual(run([{ ...waiver, policy: 'nope' }], []), [['waiver:nope', 'FAIL']]);
  assert.deepEqual(run([{ ...waiver, policy: undefined }, null], []), [['waiver:#1', 'FAIL'], ['waiver:#2', 'FAIL']]);
  assert.deepEqual(run({}, []), [['waivers', 'FAIL']]);
});
