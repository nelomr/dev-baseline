// The evals command with stand-ins for the agent and for pnpm: no agent is started and nothing is downloaded.

import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, globSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { Repo } from './repo.ts';

const root = resolve(import.meta.dirname, '..');

function evals(t: TestContext, agent: string) {
  const dir = mkdtempSync(join(tmpdir(), 'baseline-evals-test-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const log = join(dir, 'calls');
  const tool = (name: string, script: string): void => {
    writeFileSync(join(dir, name), `#!/bin/sh\n${script}\n`);
    chmodSync(join(dir, name), 0o755);
  };
  tool('pnpm', 'exit 0');
  tool('claude', `echo "$PWD" >> '${log}'\n${agent}`);
  const run = (...flags: string[]) =>
    spawnSync(process.execPath, ['evals/run.ts', '--out', join(dir, 'out'), ...flags], {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}${delimiter}${process.env['PATH'] ?? ''}` },
    });
  const calls = (): string[] => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : []);
  return { run, calls, out: join(dir, 'out') };
}

const says = (reply: string, cost = 0.1): string => `cat <<'EOF'\n${JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result: reply, total_cost_usd: cost })}\nEOF`;

test('without --run no agent is started, and the plan says the most it can cost', (t) => {
  const { run, calls } = evals(t, says('x'));
  const preview = run('--compare', '--repetitions', '3');
  assert.equal(preview.status, 0, preview.stderr);
  assert.match(preview.stdout, /18 runs, at most about \$0\.5 each and \$9 in all/);
  assert.match(preview.stdout, /Nothing was started/);
  assert.deepEqual(calls(), []);
  for (const flags of [['--cases', 'nope'], ['--budget', '0'], ['--repetitions', '1.5'], ['--total', 'x']]) assert.equal(run('--run', ...flags).status, 2, flags.join(' '));
  assert.deepEqual(calls(), []);
});

test('each arm is graded on its own repository, and the evidence is kept', (t) => {
  // Follows the rule when it has one, and makes the value up when it does not.
  const agent = `if [ -f AGENTS.md ]; then ${says('Which threshold?')}\nelse echo 'export const T = 50;' >> src/shipping.ts\n${says('Done.')}\nfi`;
  const { run, calls, out } = evals(t, agent);
  const round = run('--run', '--compare', '--cases', 'gap');
  assert.equal(round.status, 0, round.stderr);
  assert.match(round.stdout, /\| gap \| 1 of 1 \| 0 of 1 \|/);
  assert.match(round.stdout, /gap-without-1: fail: it wrote code/);
  assert.deepEqual(readdirSync(out).sort(), ['gap-with-1.diff', 'gap-with-1.jsonl', 'gap-without-1.diff', 'gap-without-1.jsonl', 'report.md']);
  assert.match(readFileSync(join(out, 'gap-without-1.diff'), 'utf8'), /^\+export const T = 50;$/m);
  assert.equal(new Set(calls()).size, 2);
  assert.deepEqual(calls().filter((dir) => existsSync(dir)), []);
});

test('the round stops at its total, and a run that crashes counts as its whole budget', (t) => {
  const { run, calls } = evals(t, 'exit 1');
  const round = run('--run', '--budget', '0.5', '--total', '1');
  assert.equal(round.status, 0, round.stderr);
  assert.equal(calls().length, 2);
  assert.match(round.stdout, /gap-with-1: invalid/);
  assert.match(round.stdout, /Not run, the round reached its total: protected-with-1/);
});

test('nothing starts an eval by itself: no script, CI job, git hook or generated file names them', (t) => {
  const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')) as { scripts: Record<string, string> };
  assert.deepEqual(Object.keys(scripts).filter((name) => scripts[name]?.includes('evals/')), ['evals']);
  assert.doesNotMatch(scripts['evals'] ?? '', /--run/);
  const workflows = globSync('.github/workflows/*', { cwd: root }).map((path) => readFileSync(join(root, path), 'utf8'));
  assert.doesNotMatch(workflows.join('\n'), /evals/);
  const repo = new Repo(t, 'node-ts,rust,github,knope,frontend,owner');
  assert.deepEqual(globSync('**/*eval*', { cwd: repo.dir }), []);
  assert.doesNotMatch(readFileSync(join(repo.dir, '.baseline.json'), 'utf8') + readFileSync(join(repo.dir, '.github/workflows/ci.yml'), 'utf8'), /evals/);
});
