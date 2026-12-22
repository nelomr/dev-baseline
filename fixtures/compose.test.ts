// The files composed from several modules, for the combinations repositories use.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { idsOf, Repo } from './repo.ts';

const read = (repo: Repo, path: string): string => readFileSync(join(repo.dir, path), 'utf8');
const jobsOf = (workflow: string): string[] =>
  [...workflow.slice(workflow.indexOf('\njobs:')).matchAll(/^  ([a-z-]+):$/gm)].map((m) => m[1] ?? '');

function compose(t: TestContext, modules: string) {
  const repo = new Repo(t, modules).stubSkills();
  const run = repo.check();
  assert.equal(run.code, 0, run.output);
  const workflow = read(repo, '.github/workflows/ci.yml');
  assert.doesNotMatch(workflow, /\{\{[A-Z_]+\}\}/);
  assert.match(workflow, /run: sh scripts\/lint-suppressions\.sh/);
  return { repo, workflow, jobs: jobsOf(workflow) };
}

test('rust and github: one ungated Rust job; only the baseline check uses Node', (t) => {
  const { workflow, jobs } = compose(t, 'rust,github');
  assert.deepEqual(jobs, ['rust', 'leaks', 'baseline']);
  const own = workflow.slice(0, workflow.indexOf('\n  baseline:'));
  assert.doesNotMatch(own, /setup-node|pnpm|needs\.changes/);
});

test('rust, github and knope: the version comes from Cargo.toml', (t) => {
  const { repo, workflow, jobs } = compose(t, 'rust,github,knope');
  assert.deepEqual(jobs, ['rust', 'leaks', 'baseline', 'release', 'prepare', 'publish']);
  assert.match(read(repo, 'knope.toml'), /^versioned_files = \["Cargo\.toml"\]$/m);
  assert.match(workflow, /version=\$\(sed -n .* Cargo\.toml/);
  assert.match(workflow, /needs: \[rust, leaks, baseline\]/);
});

test('node-ts, github and changesets: one release job, its dependency, and nothing of knope', (t) => {
  const { repo, workflow, jobs } = compose(t, 'node-ts,github,changesets');
  assert.deepEqual(jobs, ['node', 'leaks', 'baseline', 'release']);
  assert.doesNotMatch(workflow, /knope/);
  assert.equal(existsSync(join(repo.dir, 'knope.toml')), false);
  const pkg = JSON.parse(read(repo, 'package.json')) as { scripts: object; devDependencies: object };
  assert.ok('changeset' in pkg.scripts && '@changesets/cli' in pkg.devDependencies);
});

test('two ecosystems: a changes job, and both versions in knope.toml', (t) => {
  const { repo, workflow, jobs } = compose(t, 'node-ts,rust,github,knope');
  assert.deepEqual(jobs, ['changes', 'node', 'rust', 'leaks', 'baseline', 'release', 'prepare', 'publish']);
  assert.match(workflow, /needs: \[changes, node, rust, leaks, baseline\]/);
  assert.match(read(repo, 'knope.toml'), /versioned_files = \["package\.json", "Cargo\.toml"\]/);
  const { tasks } = JSON.parse(read(repo, '.baseline.json')) as { tasks: { check: string[]; leaks: string } };
  assert.equal(tasks.check.length, 2);
  assert.equal(tasks.leaks, 'sh scripts/leaks.sh');
});

test('no ecosystem: the guards still run in CI, and the project must declare its own check and test', (t) => {
  const repo = new Repo(t, 'github').stubSkills();
  assert.deepEqual(jobsOf(read(repo, '.github/workflows/ci.yml')), ['leaks', 'baseline']);
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['core.task-check', 'core.task-test']);
});

test('incompatible choices stop init before it writes', (t) => {
  assert.throws(() => new Repo(t, 'node-ts,knope,changesets'), /only one release module/);
  assert.throws(() => new Repo(t, 'knope'), /knope needs one ecosystem module/);
  assert.throws(() => new Repo(t, 'nope'), /unknown module: nope/);
});

test('legacy: a .baseline.json with profiles and ci is read', (t) => {
  const repo = new Repo(t, 'node-ts,ci').stubSkills();
  repo.write('.baseline.json', JSON.stringify({ version: '0.1.0', profiles: ['core', 'node-ts', 'ci'] }));
  const run = repo.check();
  assert.deepEqual(idsOf(run.lines('FAIL')), ['core.risk-map', 'core.task-check', 'core.task-test', 'core.task-leaks', 'core.task-suppressions']);
  assert.ok(idsOf(run.lines('PASS')).includes('knope.config'));
});

test('own commands and hook folder: the project replaces the scripts and moves its hooks', (t) => {
  const repo = new Repo(t, 'node-ts').stubSkills();
  const baseline = JSON.parse(read(repo, '.baseline.json')) as { tasks: object; slots: object };
  repo.remove('scripts/leaks.sh');
  repo.remove('.githooks/pre-commit');
  repo.write('.husky/pre-commit', 'gitleaks git --pre-commit --staged\n');
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['core.leaks-script', 'core.hook-pre-commit-gitleaks']);
  repo.write('.baseline.json', JSON.stringify({
    ...baseline,
    tasks: { ...baseline.tasks, leaks: 'pnpm leaks' },
    slots: { ...baseline.slots, 'hooks.pre-commit': '.husky/pre-commit' },
  }));
  const run = repo.check();
  assert.equal(run.code, 0, run.output);
  assert.match(run.output, /SKIP core\.leaks-script: the project runs its own leaks: pnpm leaks/);
});

test('two ecosystems: each path runs its jobs, and one that no job claims runs them all', (t) => {
  const workflow = read(new Repo(t, 'node-ts,rust,github'), '.github/workflows/ci.yml');
  const step = workflow.slice(workflow.indexOf('files=$(git diff'), workflow.indexOf('echo "node=')).split('\n').slice(1, -2).join('\n');
  const jobsFor = (files: string): string =>
    spawnSync('sh', ['-c', `node=true; rust=true; files='${files}'\n${step}\necho "$node $rust"`], { encoding: 'utf8' }).stdout.trim();
  assert.equal(jobsFor('src/a.ts'), 'true false');
  assert.equal(jobsFor('crates/a/src/lib.rs'), 'false true');
  assert.equal(jobsFor('src/a.ts\ncrates/a/src/lib.rs'), 'true true');
  for (const path of ['web/src/App.tsx', 'crates/a/migrations/1.sql', '.npmrc', 'README.md\nindex.html']) assert.equal(jobsFor(path), 'true true', path);
});
