// A Rust repository written by init, used with no Node in PATH: the post-edit hook and the git hooks.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, globSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { Repo } from './repo.ts';
import { Sandbox } from './sandbox.ts';

const ALLOW = '#[' + 'allow(dead_code)]';

function rustRepo(t: TestContext, modules = 'rust'): Sandbox {
  const box = new Sandbox(t, new Repo(t, modules).dir);
  box.git('init', '--quiet', '-b', 'main');
  box.git('config', 'core.hooksPath', '.githooks');
  box.write('Cargo.toml', '[workspace]\n');
  box.write('lib.rs', 'pub fn one() -> u8 {\n    1\n}\n');
  return box;
}

const edit = (box: Sandbox, path: string, env: Record<string, string> = {}) =>
  box.run(join(box.dir, '.claude/hooks/quality-gate.sh'), [], {
    input: JSON.stringify({ tool_input: { file_path: join(box.dir, path) } }),
    env: { CLAUDE_PROJECT_DIR: box.dir, ...env },
  });

test('rust-no-node: init leaves no JavaScript or TypeScript and names no Node command', (t) => {
  const box = rustRepo(t);
  assert.deepEqual(globSync('**/*.{ts,mts,js,mjs,cjs}', { cwd: box.dir }), []);
  const found = box.run(join(box.bin, 'grep'), ['-rnE', 'pnpm|vp (check|test|staged)|node scripts|node_modules/', 'CLAUDE.md', 'AGENTS.md', 'docs', '.gitignore', '.agents/skills', 'openspec']);
  assert.equal(found.stdout, '');
});

test('rust-no-node: a clean Rust edit passes, a finding blocks with exit 2 and its report', (t) => {
  const box = rustRepo(t);
  assert.equal(edit(box, 'lib.rs').status, 0, edit(box, 'lib.rs').stderr);

  const clippy = edit(box, 'lib.rs', { CARGO_CLIPPY: 'too many lines' });
  assert.equal(clippy.status, 2);
  assert.match(clippy.stderr, /too many lines/);

  const empty = { CARGO_CLIPPY: 'no targets', CARGO_METADATA: '{"packages":[],"workspace_members":[]}' };
  assert.equal(edit(box, 'lib.rs', empty).status, 0);

  box.write('lib.rs', `${ALLOW}\npub fn one() {}\n`);
  const suppressed = edit(box, 'lib.rs');
  assert.equal(suppressed.status, 2);
  assert.match(suppressed.stderr, /lib\.rs:1: suppression/);
});

test('rust-no-node: the Rust guards run after an edit, and only when the repo has them', (t) => {
  const box = rustRepo(t);
  box.write('crates/a/b/src/domain/x.rs', 'use std::fs;\n');
  const run = edit(box, 'crates/a/b/src/domain/x.rs');
  assert.equal(run.status, 2);
  assert.match(run.stderr, /uses std::fs/);

  const plain = rustRepo(t, 'core');
  plain.write('crates/a/b/src/domain/x.rs', 'use std::fs;\n');
  assert.equal(edit(plain, 'crates/a/b/src/domain/x.rs').status, 0);
});

test('post-edit: files outside the repo, in build output or without a gate pass', (t) => {
  const box = rustRepo(t);
  box.write('target/x.rs', ALLOW);
  box.write('notes.md', ALLOW);
  for (const path of ['target/x.rs', 'notes.md', 'missing.rs']) assert.equal(edit(box, path).status, 0);
});

test('post-edit: a repo without its own gate uses the one of the session project', (t) => {
  const session = rustRepo(t);
  const other = new Sandbox(t);
  other.git('init', '--quiet');
  other.write('lib.rs', `${ALLOW}\n`);
  const run = session.run(join(session.dir, '.claude/hooks/quality-gate.sh'), [], {
    input: JSON.stringify({ tool_input: { file_path: join(other.dir, 'lib.rs') } }),
    env: { CLAUDE_PROJECT_DIR: session.dir },
  });
  assert.equal(run.status, 2);
  assert.match(run.stderr, /suppression/);
});

test('check-file: knows nothing about agents: a path in, 0 or 1 out', (t) => {
  const box = rustRepo(t);
  const script = join(box.dir, 'scripts/check-file.sh');
  assert.equal(box.run(script, ['lib.rs']).status, 0);
  assert.equal(box.run(script, ['lib.rs'], { env: { CARGO_CLIPPY: 'bad' } }).status, 1);
  assert.equal(box.run(script).status, 2);
});

const commit = (box: Sandbox, message: string, env: Record<string, string> = {}) =>
  box.run(join(box.bin, 'git'), ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false', 'commit', '-m', message], { env });

test('rust-no-node: commits pass through the hooks; a leak, bad format or bad message stops them', (t) => {
  const box = rustRepo(t);
  box.git('add', '-A');
  assert.equal(commit(box, 'feat: first').status, 0, commit(box, 'feat: first').stderr);

  box.write('lib.rs', 'fn two() {}\n');
  box.git('add', '-A');
  const format = commit(box, 'feat: two', { CARGO_FMT: 'Diff in lib.rs' });
  assert.notEqual(format.status, 0);
  assert.match(format.stdout + format.stderr, /Diff in lib\.rs/);
  assert.notEqual(commit(box, 'two').status, 0);
  assert.equal(commit(box, 'feat: two').status, 0);

  box.write('notes.md', 'x\n');
  box.git('add', '-A');
  assert.equal(commit(box, 'docs: notes', { CARGO_FMT: 'not a Rust commit' }).status, 0);

  box.write('notes.md', 'LEAK-MARK\n');
  box.git('add', '-A');
  assert.match(commit(box, 'docs: leak').stderr, /leaks found/);
});

test('rust-no-node: pre-push scans the pushed commits of new and known branches', (t) => {
  const box = rustRepo(t);
  const remote = new Sandbox(t);
  remote.git('init', '--quiet', '--bare');
  box.git('remote', 'add', 'origin', remote.dir);
  box.git('add', '-A');
  box.git('commit', '--quiet', '-m', 'feat: first');
  assert.equal(box.git('push', '--quiet', 'origin', 'main').status, 0);
  box.write('a.txt', 'LEAK-MARK\n');
  box.git('add', '-A');
  box.git('commit', '--quiet', '--no-verify', '-m', 'feat: leak');
  assert.notEqual(box.git('push', 'origin', 'main').status, 0);
  assert.notEqual(box.git('push', 'origin', 'main:other').status, 0);
});

test('git hooks: a missing tool stops the commit and is named', (t) => {
  const box = rustRepo(t);
  box.git('add', '-A');
  box.without('cargo');
  assert.match(commit(box, 'feat: x').stderr, /cargo is not installed/);
  box.without('gitleaks');
  assert.match(commit(box, 'feat: x').stderr, /gitleaks is not installed/);
});

test('commit-msg: the Conventional Commits header, and the messages git writes itself', (t) => {
  const box = rustRepo(t);
  const check = (message: string) => {
    box.write('MSG', message);
    return box.run(join(box.dir, '.githooks/commit-msg'), ['MSG']).status;
  };
  for (const good of [
    'feat: x', 'fix(core)!: y', 'chore(deps-dev): z\n\nbody', '# comment\n\nci: a', 'Merge branch \'x\'', 'Revert "feat: x"',
    'fixup! feat: x', `feat: ${'a'.repeat(94)}`,
  ]) assert.equal(check(good), 0, good);
  for (const bad of ['x', 'feat x', 'feat:x', 'feat: ', 'Feat: x', 'feature: x', 'feat(): x', '', '# only', `feat: ${'a'.repeat(95)}`]) {
    assert.equal(check(bad), 1, bad);
  }
});

test('node repo: the hooks also run vp staged and commitlint, and fail when they are not installed', (t) => {
  const box = new Sandbox(t, new Repo(t, 'node-ts').dir);
  box.git('init', '--quiet');
  box.git('config', 'core.hooksPath', '.githooks');
  box.write('a.md', 'x\n');
  box.git('add', 'a.md');
  assert.match(commit(box, 'docs: a').stderr, /vp is not installed/);
  const bin = join(box.dir, 'node_modules/.bin');
  mkdirSync(bin, { recursive: true });
  const fake = (name: string, text: string): void => {
    writeFileSync(join(bin, name), `#!/bin/sh\n${text}\n`);
    chmodSync(join(bin, name), 0o755);
  };
  fake('vp', 'echo "$*" > vp.log');
  assert.match(commit(box, 'docs: a').stderr, /commitlint is not installed/);
  fake('commitlint', 'echo "from commitlint" >&2; exit 1');
  assert.match(commit(box, 'docs: a').stderr, /from commitlint/);
  fake('commitlint', 'exit 0');
  assert.equal(commit(box, 'docs: a').status, 0);
  assert.equal(existsSync(join(box.dir, 'vp.log')), true);
  assert.equal(box.run(join(box.bin, 'cat'), ['vp.log']).stdout, 'staged\n');
});
