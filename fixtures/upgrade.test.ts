// `upgrade` on repositories written by an older baseline, and on one that never had it.

import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { idsOf, Repo } from './repo.ts';
import { Sandbox } from './sandbox.ts';

const root = resolve(import.meta.dirname, '..');

// This baseline with changes, as the next version.
function nextBaseline(t: TestContext, changes: [path: string, from: string, to: string][]): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'baseline-next-')));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const path of ['core', 'modules', 'presets', 'schemas', 'tools', 'baseline.json']) cpSync(join(root, path), join(dir, path), { recursive: true });
  const box = new Sandbox(t, dir);
  const manifest = JSON.parse(readFileSync(join(dir, 'baseline.json'), 'utf8')) as object;
  box.write('baseline.json', JSON.stringify({ ...manifest, version: '99.0.0' }));
  for (const [path, from, to] of changes) {
    const text = readFileSync(join(dir, path), 'utf8');
    assert.ok(text.includes(from), path);
    box.write(path, text.replace(from, to));
  }
  return dir;
}

function upgrade(baseline: string, dir: string, ...flags: string[]) {
  return spawnSync(process.execPath, [join(baseline, 'tools/upgrade.ts'), dir, '--presets', baseline, ...flags], { encoding: 'utf8' });
}

const snapshot = (dir: string): Record<string, string> =>
  Object.fromEntries(readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((p) => statSync(join(dir, p)).isFile()).map((p) => [p, readFileSync(join(dir, p), 'utf8')]));

test('upgrade: untouched files move, project changes stay, and the patch applies', (t) => {
  const repo = new Repo(t, 'rust').stubSkills();
  const read = (path: string): string => readFileSync(join(repo.dir, path), 'utf8');
  repo.replace('AGENTS.md', '## Stack\n', '## Stack\n\nOur own stack.\n');
  repo.replace('clippy.toml', 'too-many-lines-threshold = 60', 'too-many-lines-threshold = 40');
  repo.replace('deny.toml', '[advisories]', '# ours\n[advisories]');
  repo.replace('scripts/agent-policy.json', '".baseline.json"', '".baseline.json",\n    "ours.txt"');
  repo.remove('rustfmt.toml');
  repo.setBaseline({ tasks: { check: 'make check', test: 'make test', leaks: 'sh scripts/leaks.sh' } });
  const next = nextBaseline(t, [
    ['core/AGENTS.md.tmpl', 'No own readings', 'No readings of your own'],
    ['core/scripts/leaks.sh', '\n', '\n# new\n'],
    ['modules/ecosystem/rust/clippy.toml', 'too-many-lines-threshold = 60', 'too-many-lines-threshold = 50'],
    ['core/scripts/agent-policy.json', '".baseline.json"', '".baseline.json",\n    "new.txt"'],
    ['modules/agent/claude/CLAUDE.md', 'Delegate with', 'Always delegate with'],
  ]);

  const before = snapshot(repo.dir);
  const preview = upgrade(next, repo.dir);
  assert.equal(preview.status, 0, preview.stderr);
  assert.deepEqual(snapshot(repo.dir), before);
  assert.match(preview.stdout, /Deleted by the project: left out:\n {2}rustfmt\.toml/);
  assert.doesNotMatch(preview.stdout, /deny\.toml/);

  const run = upgrade(next, repo.dir, '--write');
  assert.equal(run.status, 0, run.stderr);
  assert.match(read('AGENTS.md'), /Our own stack\.[^]*`make check`[^]*No readings of your own/);
  assert.match(read('scripts/leaks.sh'), /^# new$/m);
  assert.match(read('CLAUDE.md'), /Always delegate/);
  assert.match(read('clippy.toml'), /too-many-lines-threshold = 40/);
  const { paths } = JSON.parse(read('scripts/agent-policy.json')) as { paths: string[] };
  assert.ok(paths.includes('ours.txt') && paths.includes('new.txt'));
  assert.equal(existsSync(join(repo.dir, 'rustfmt.toml')), false);
  const baseline = JSON.parse(read('.baseline.json')) as { version: string; tasks: Record<string, string> };
  assert.deepEqual([baseline.version, baseline.tasks['check']], ['99.0.0', 'make check']);

  assert.match(upgrade(next, repo.dir, '--write').stderr, /still there from the last upgrade/);
  const applied = spawnSync('git', ['apply', '.baseline-upgrade.patch'], { cwd: repo.dir, encoding: 'utf8' });
  assert.equal(applied.status, 0, applied.stderr);
  assert.match(read('clippy.toml'), /too-many-lines-threshold = 50/);
  repo.remove('.baseline-upgrade.patch');
  const after = snapshot(repo.dir);
  assert.equal(upgrade(next, repo.dir, '--write').status, 0);
  assert.deepEqual(snapshot(repo.dir), after);
});

test('upgrade: a repository newer than the checkout is refused', (t) => {
  const repo = new Repo(t, 'rust');
  repo.setBaseline({ version: '99.0.0' });
  assert.match(upgrade(root, repo.dir).stderr, /newer than this checkout/);
});

test('adoption: an existing repository keeps every file, and passes once the patch is in', (t) => {
  const box = new Sandbox(t);
  const mine: Record<string, string> = {
    'Cargo.toml': '[workspace]\n',
    'AGENTS.md': '# Ours\n\nOur rules.\n',
    'CLAUDE.md': '@AGENTS.md\n',
    'clippy.toml': 'too-many-lines-threshold = 90\n',
    '.gitignore': 'ours\n',
    '.claude/settings.json': '{ "permissions": { "allow": ["Bash(ls)"] }, "model": "x" }\n',
  };
  for (const [path, content] of Object.entries(mine)) box.write(path, content);
  const read = (path: string): string => readFileSync(join(box.dir, path), 'utf8');

  const run = upgrade(root, box.dir, '--write', '--name', 'ours');
  assert.equal(run.status, 0, run.stderr);
  for (const path of ['AGENTS.md', 'CLAUDE.md', 'clippy.toml', 'Cargo.toml']) assert.equal(read(path), mine[path], path);
  assert.match(read('.gitignore'), /target\/\n[^]*ours\n$/);
  const settings = JSON.parse(read('.claude/settings.json')) as { model: string; permissions: { allow: string[]; deny: string[] } };
  assert.deepEqual([settings.model, settings.permissions.allow], ['x', ['Bash(ls)']]);
  assert.ok(settings.permissions.deny.includes('Bash(git stash *)'));
  assert.deepEqual((JSON.parse(read('.baseline.json')) as { modules: string[] }).modules, ['core', 'claude', 'rust']);

  assert.equal(spawnSync('git', ['apply', '.baseline-upgrade.patch'], { cwd: box.dir }).status, 0);
  assert.match(read('AGENTS.md'), /^# Ours\n\nOur rules\.\n\n<!-- baseline:begin precedence -->/);
  const failed = spawnSync(process.execPath, ['tools/check.ts', box.dir], { cwd: root, encoding: 'utf8' }).stdout.split('\n').filter((l) => l.startsWith('FAIL'));
  assert.deepEqual(idsOf(failed).filter((id) => !/skill/.test(id)), []);
});

test('adoption: nothing is written through a symbolic link', (t) => {
  const box = new Sandbox(t);
  const outside = new Sandbox(t);
  box.write('AGENTS.md', '# Ours\n');
  symlinkSync('AGENTS.md', join(box.dir, 'CLAUDE.md'));
  symlinkSync(outside.dir, join(box.dir, 'scripts'));
  const run = upgrade(root, box.dir, '--write', '--modules', 'core,claude');
  assert.equal(run.status, 0, run.stderr);
  assert.equal(readFileSync(join(box.dir, 'AGENTS.md'), 'utf8'), '# Ours\n');
  assert.deepEqual(readdirSync(outside.dir), []);
  assert.match(run.stdout, /Compare by hand[^\n]*\n[^]*CLAUDE\.md/);
});

test('adoption: odd files are left for the human, byte for byte, and the rest is written', (t) => {
  const box = new Sandbox(t);
  const latin1 = Buffer.from([0x63, 0x61, 0x66, 0xe9, 0x2f, 0x0a]);
  writeFileSync(join(box.dir, '.gitignore'), latin1);
  box.write('AGENTS.md/note', 'a folder\n');
  box.write('docs', 'a file\n');
  const run = upgrade(root, box.dir, '--write', '--modules', 'core');
  assert.equal(run.status, 0, run.stderr);
  assert.deepEqual(readFileSync(join(box.dir, '.gitignore')), latin1);
  assert.equal(readFileSync(join(box.dir, 'docs'), 'utf8'), 'a file\n');
  for (const path of ['.gitignore', 'AGENTS.md', 'docs/process/orchestration.md']) assert.ok(run.stdout.includes(`  ${path}\n`), path);
  assert.ok(existsSync(join(box.dir, 'scripts/leaks.sh')) && existsSync(join(box.dir, '.baseline.lock.json')));
});

test('upgrade: a folder inside a git repository is refused', (t) => {
  const box = new Sandbox(t);
  box.git('init', '--quiet');
  box.write('pkg/Cargo.toml', '');
  const run = upgrade(root, join(box.dir, 'pkg'), '--write');
  assert.equal(run.status, 1);
  assert.match(run.stderr, /run this on its root/);
  assert.deepEqual(readdirSync(join(box.dir, 'pkg')), ['Cargo.toml']);
});

test('init: a link or a file in the way is a conflict, and nothing is written', (t) => {
  for (const place of [
    (box: Sandbox, outside: Sandbox) => symlinkSync(outside.dir, join(box.dir, 'scripts')),
    (box: Sandbox, outside: Sandbox) => symlinkSync(join(outside.dir, 'gone'), join(box.dir, 'AGENTS.md')),
    (box: Sandbox) => box.write('docs', 'a file\n'),
  ]) {
    const [box, outside] = [new Sandbox(t), new Sandbox(t)];
    place(box, outside);
    const run = spawnSync(process.execPath, ['tools/init.ts', box.dir, '--name', 'x', '--modules', 'core', '--presets', root], { cwd: root, encoding: 'utf8' });
    assert.equal(run.status, 1);
    assert.match(run.stderr, /Refusing to write/);
    assert.deepEqual([readdirSync(box.dir).length, readdirSync(outside.dir)], [1, []]);
  }
});
