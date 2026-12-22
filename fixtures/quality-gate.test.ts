import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import type { TestContext } from 'node:test';
import { Repo } from './repo.ts';

// A workspace without members: the hook skips clippy, so only the guard scripts decide.
function editRust(t: TestContext, guard?: string) {
  const repo = new Repo(t, 'core');
  spawnSync('git', ['init', '--quiet'], { cwd: repo.dir });
  repo.write('Cargo.toml', '[workspace]\nmembers = []\n');
  repo.write('lib.rs', 'pub fn one() -> u8 {\n    1\n}\n');
  if (guard !== undefined) repo.write('scripts/rs-file-lines.ts', guard);
  return spawnSync(join(repo.dir, '.claude/hooks/quality-gate.sh'), {
    input: JSON.stringify({ tool_input: { file_path: join(repo.dir, 'lib.rs') } }),
    env: { ...process.env, CLAUDE_PROJECT_DIR: repo.dir },
    encoding: 'utf8',
  });
}

test('a Rust edit passes in a repo without the rs-* guard scripts', (t) => {
  const run = editRust(t);
  assert.equal(run.status, 0, run.stderr);
});

test('a Rust edit still fails when a guard script that exists reports a finding', (t) => {
  const run = editRust(t, 'console.error("too long");\nprocess.exit(1);\n');
  assert.equal(run.status, 2);
  assert.match(run.stderr, /too long/);
});
