import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { Check } from '../lib/manifest.ts';
import { renderReport } from '../lib/report.ts';

const checks: Check[] = [
  { id: 'minor', kind: 'file-exists', path: 'a', why: 'nice', severity: 'recommended' },
  { id: 'plain', kind: 'file-equals', path: 'b', src: 'core/b', why: 'same' },
  { id: 'leak', kind: 'file-exists', path: 'c', why: 'secrets', severity: 'critical', fix: 'do this' },
  { id: 'fine', kind: 'file-exists', path: 'd', why: 'x' },
];

const report = renderReport({
  version: '1.0.0',
  modules: ['core', 'codex'],
  checks,
  outcomes: [
    { id: 'minor', status: 'FAIL', detail: 'a is missing' },
    { id: 'plain', status: 'FAIL', detail: 'b differs' },
    { id: 'leak', status: 'FAIL', detail: 'c is missing' },
    { id: 'fine', status: 'PASS', detail: '' },
    { id: 'waiver:old', status: 'FAIL', detail: 'expired' },
    { id: 'w', status: 'WAIVED', detail: 'reason' },
  ],
  enforcement: [{ policy: 'Edits', levels: { claude: 'enforced', codex: 'hook-enforced' }, backstop: 'CI' }],
});

test('failures go from critical to recommended, a bad waiver is critical, each with its fix', () => {
  assert.deepEqual([...report.matchAll(/^## (.*)$/gm)].map((m) => m[1]), [
    'Critical (2)', 'Required (1)', 'Recommended (1)', 'Waived (1)', 'What each agent enforces',
  ]);
  assert.match(report, /`leak`: c is missing\n {2}- Why: secrets\n {2}- Fix: do this/);
  assert.match(report, /Fix: copy `core\/b` from the baseline/);
  assert.match(report, /`waiver:old`: expired\n {2}- Fix: the human/);
  assert.match(report, /1 passed, 4 failed, 1 waived, 0 skipped/);
});

test('the enforcement table has only the chosen agents, and is left out without one', () => {
  assert.match(report, /\| Policy \| codex \| Backstop \|\n\| --- \| --- \| --- \|\n\| Edits \| hook-enforced \| CI \|/);
  assert.doesNotMatch(report, /claude/);
  assert.doesNotMatch(renderReport({ version: '1', modules: ['core'], checks, outcomes: [], enforcement: [] }), /enforces/);
});
