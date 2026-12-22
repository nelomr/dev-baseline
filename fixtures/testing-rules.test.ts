// The testing rules every repository gets, and the optional `e2e` task.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { Repo } from './repo.ts';

const root = resolve(import.meta.dirname, '..');
// Without line breaks, so that rewrapping a paragraph breaks no test.
const textOf = (path: string): string => readFileSync(path, 'utf8').replace(/\s+/g, ' ');

test('AGENTS.md asks to reproduce a bug first and to fix a flaky test, not to repeat it', (t) => {
  const text = textOf(join(new Repo(t, 'rust').dir, 'AGENTS.md'));
  assert.match(text, /bug fix starts with a failing test that reproduces it/i);
  assert.match(text, /flaky test is a bug[^.]*no fixed waits[^.]*until it passes/i);
});

test('the process says what critical properties and journeys need, and what the human decides', (t) => {
  const text = textOf(join(new Repo(t, 'rust').dir, 'docs/process/orchestration.md'));
  assert.match(text, /### Property tests .*critical area.*at least two.*the human confirms/i);
  assert.match(text, /### End-to-end tests .*human approves the list of journeys and the expected result.*never changed to make it pass/i);
});

test('both presets ask for the input and output at each limit', () => {
  for (const name of ['baseline', 'baseline-lite']) {
    const rules = textOf(join(root, `presets/${name}.yaml`));
    assert.match(rules, /limit[^.]*input and output[^.]*at the limit and on both sides/i, name);
  }
});

test('e2e: init does not declare it, no check needs it, and a declared one is listed after an upgrade', (t) => {
  const repo = new Repo(t, 'rust').stubSkills();
  const read = (path: string): string => readFileSync(join(repo.dir, path), 'utf8');
  const baseline = JSON.parse(read('.baseline.json')) as { tasks: Record<string, string> };
  assert.equal(baseline.tasks['e2e'], undefined);
  assert.equal(repo.check().code, 0);
  repo.setBaseline({ tasks: { ...baseline.tasks, e2e: 'make e2e' } });
  const run = spawnSync(process.execPath, ['tools/upgrade.ts', repo.dir, '--write', '--presets', root], { cwd: root, encoding: 'utf8' });
  assert.equal(run.status, 0, run.stderr);
  assert.match(read('AGENTS.md'), /^- `e2e`: `make e2e`$/m);
  assert.equal(repo.check().code, 0);
});
