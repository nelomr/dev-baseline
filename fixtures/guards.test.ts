// The guard scripts, run as they ship. Keywords are built by concatenation so this file holds no suppression.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';
import { join, resolve } from 'node:path';
import { cpSync } from 'node:fs';
import { Sandbox } from './sandbox.ts';

const root = resolve(import.meta.dirname, '..');
const OXLINT = 'oxlint' + '-disable';
const ESLINT = 'eslint' + '-disable';
const ALLOW = '#[' + 'allow(dead_code)]';
const STRYKER = 'Stryker ' + 'disable';
const SKIP = '#[' + 'mutants::' + 'skip]';
const TS = 'packages/ui/src/blocks.ts';
const RS = 'crates/core/engine/src/domain/rules.rs';

function guard(t: TestContext, script: string): Sandbox {
  const box = new Sandbox(t);
  cpSync(join(root, script), join(box.dir, 'scripts', script.split('/').at(-1) ?? ''));
  box.git('init', '--quiet');
  return box;
}

const lines = (text: string): string[] => text.split('\n').filter((line) => line !== '');

function suppressions(t: TestContext, files: Record<string, string[]>, exceptions: unknown = []) {
  const box = guard(t, 'core/scripts/lint-suppressions.sh');
  box.write('scripts/lint-suppressions/exceptions.json', JSON.stringify(exceptions));
  for (const [path, text] of Object.entries(files)) box.write(path, text.join('\n') + '\n');
  box.git('add', '-A');
  const run = box.run(join(box.dir, 'scripts/lint-suppressions.sh'));
  return { box, code: run.status, found: lines(run.stderr) };
}

for (const line of [
  `// ${OXLINT}-next-line no-console`,
  `// ${ESLINT}-next-line no-console`,
  `run(); // ${OXLINT}-line no-console`,
  `run(); // ${ESLINT}-line no-console`,
  `/* ${OXLINT} no-console */`,
  `/* ${ESLINT} no-console */`,
]) {
  test(`suppressions: reports ${line}`, (t) => {
    const { code, found } = suppressions(t, { [TS]: ['export const a = 1;', '', `    ${line}`, 'x();'] });
    assert.equal(code, 1);
    assert.deepEqual(found, [`${TS}:3: suppression: ${line}`]);
  });
}

for (const line of [ALLOW, '#![' + 'allow(dead_code)]', '#[' + 'expect(dead_code)]', '#![' + 'expect(dead_code)]']) {
  test(`suppressions: reports ${line}`, (t) => {
    assert.deepEqual(suppressions(t, { [RS]: ['pub struct Rule;', '', line] }).found, [`${RS}:3: suppression: ${line}`]);
  });
}

test('suppressions: scans every source extension and nothing else, names with spaces and = included', (t) => {
  const line = `// ${OXLINT}-next-line no-console`;
  const source = ['ts', 'mts', 'cts', 'tsx', 'js', 'mjs', 'cjs', 'vue', 'rs'].map((ext) => `src/sample.${ext}`);
  const odd = ['src/a b.ts', 'src/a=b.ts', 'src/ñ.ts'];
  const other = ['docs/x.md', 'docs/x.ts.md', 'src/data.json', 'src/xts'];
  const files = Object.fromEntries([...source, ...odd, ...other].map((path) => [path, [line]]));
  const { found } = suppressions(t, files);
  assert.deepEqual(found.toSorted(), [...source, ...odd].map((path) => `${path}:1: suppression: ${line}`).toSorted());
});

test('suppressions: an exception clears only its own path and pattern', (t) => {
  const kept = `// ${OXLINT}-next-line no-debugger`;
  const files = { [TS]: [`// ${OXLINT}-next-line no-console`, kept], 'src/other.ts': [`// ${OXLINT}-line no-console`] };
  const exception = { path: TS, pattern: 'no-console', reason: 'r', date: '2026-12-18' };
  assert.deepEqual(suppressions(t, files, [exception]).found, [
    `${TS}:2: suppression: ${kept}`,
    `src/other.ts:1: suppression: // ${OXLINT}-line no-console`,
  ]);
});

for (const [name, exceptions] of [
  ['not a list', {}],
  ['a missing field', [{ path: TS, pattern: 'x', reason: 'r' }]],
  ['an empty pattern, which would match every line', [{ path: TS, pattern: '', reason: 'r', date: 'd' }]],
  ['a pattern with a line break', [{ path: TS, pattern: 'x\ny', reason: 'r', date: 'd' }]],
] as const) {
  test(`suppressions: refuses an exceptions file with ${name}`, (t) => {
    const { code, found } = suppressions(t, { [TS]: ['a();'] }, exceptions);
    assert.equal(code, 1);
    assert.match(found.join('\n'), /exceptions\.json must list/);
  });
}

test('suppressions: a mutation annotation needs a reason', (t) => {
  const bare = `// ${STRYKER} next-line ArrayDeclaration`;
  const { found } = suppressions(t, {
    'a.ts': [`// ${STRYKER} next-line ArrayDeclaration: never read`, bare, `// ${STRYKER}d by hand`],
    'b.rs': [`${SKIP} // equivalent bound`, SKIP, `${SKIP} //`],
  });
  assert.deepEqual(found, [
    `a.ts:2: annotation-without-reason: ${bare}`,
    `b.rs:2: annotation-without-reason: ${SKIP}`,
    `b.rs:3: annotation-without-reason: ${SKIP} //`,
  ]);
});

test('suppressions: scans only the given files, relative or absolute, and exits 0 when clean', (t) => {
  const { box } = suppressions(t, { 'bad.ts': [`// ${OXLINT}-line x`], 'good.ts': ['a();'] });
  const script = join(box.dir, 'scripts/lint-suppressions.sh');
  assert.equal(box.run(script, ['good.ts']).status, 0);
  const absolute = box.run(script, [join(box.dir, 'bad.ts')]);
  assert.equal(absolute.status, 1);
  assert.match(absolute.stderr, /^bad\.ts:1: suppression/);
  assert.equal(box.run(script, ['deleted.ts']).status, 0);
});

test('suppressions: without jq it fails and names it', (t) => {
  const { box } = suppressions(t, {});
  box.without('jq');
  const run = box.run(join(box.dir, 'scripts/lint-suppressions.sh'));
  assert.equal(run.status, 1);
  assert.match(run.stderr, /jq is not installed/);
});

const ENGINE = 'crates/core/engine/src/domain/rules.rs';
const VERTICAL = 'verticals/example/crates/signer/src/domain/payload.rs';

function purity(t: TestContext, files: Record<string, string>): string[] {
  const box = guard(t, 'modules/ecosystem/rust/scripts/rs-domain-purity.sh');
  for (const [path, text] of Object.entries(files)) box.write(path, text);
  const run = box.run(join(box.dir, 'scripts/rs-domain-purity.sh'));
  const found = lines(run.stderr);
  assert.equal(run.status, found.length === 0 ? 0 : 1, run.stderr);
  return found.map((line) => line.replace('rs-domain-purity: ', ''));
}

for (const [name, line] of [
  ['crate::adapters', 'use crate::adapters::sqlite::Store;'],
  ['super::adapters', 'use super::adapters::sqlite::Store;'],
  ['std::fs', 'use std::fs;'],
  ['std::net', 'pub use std::net::TcpStream;'],
  ['std::process', 'pub(crate) use std::process::Command;'],
  ['tokio', 'use tokio::sync::Mutex;'],
  ['tauri', 'use tauri_plugin_store::Store;'],
  ['reqwest', 'use reqwest::Client;'],
  ['rusqlite', 'use rusqlite::Connection;'],
  ['SystemTime::now', 'let now = SystemTime::now();'],
  ['Instant::now', 'let now = Instant::now();'],
  ['Utc::now', 'let now = Utc::now();'],
  ['Local::now', 'let now = Local::now();'],
  ['std::process', 'use std::{\n    // note;\n    process,\n};'],
  ['crate::adapters', 'use crate::{domain::x, adapters::{db}};'],
  ['std::fs', 'use std::fs'],
] as const) {
  test(`purity: refuses ${name} in ${JSON.stringify(line)}`, (t) => {
    assert.deepEqual(purity(t, { [ENGINE]: `pub struct Rule;\n\n${line}\n` }), [`${ENGINE}:3 uses ${name}`]);
  });
}

test('purity: covers both zones and the module root, and reports each name of a group', (t) => {
  const files = { [ENGINE]: 'use std::{fs, net};\n', [VERTICAL]: 'use std::fs;\n', 'crates/core/engine/src/domain.rs': 'use std::fs;\n' };
  assert.deepEqual(purity(t, files).toSorted(), [
    'crates/core/engine/src/domain.rs:1 uses std::fs',
    `${ENGINE}:1 uses std::fs`,
    `${ENGINE}:1 uses std::net`,
    `${VERTICAL}:1 uses std::fs`,
  ]);
});

test('purity: passes comments, longer words, adapters, build output and an empty repo', (t) => {
  assert.deepEqual(purity(t, {}), []);
  assert.deepEqual(
    purity(t, {
      [ENGINE]: '// use std::fs;\n    // use tokio::sync::Mutex;\nuse std::collections::BTreeMap;\nuse std::network::Id;\nlet t = GeoLocal::now();\n',
      'crates/core/engine/src/adapters/store.rs': 'use std::fs;\n',
      'crates/core/target/src/domain/x.rs': 'use std::fs;\n',
    }),
    [],
  );
});

test('file-lines: counts code lines, not blanks or comments, in the three roots', (t) => {
  const box = guard(t, 'modules/ecosystem/rust/scripts/rs-file-lines.sh');
  const script = join(box.dir, 'scripts/rs-file-lines.sh');
  const code = (n: number): string => 'x();\n'.repeat(n);
  box.write('crates/a/src/ok.rs', `${code(600)}\n   \n  // note\n`);
  box.write('crates/a/target/big.rs', code(700));
  box.write('other/big.rs', code(700));
  assert.equal(box.run(script).status, 0);
  for (const zone of ['crates', 'apps', 'verticals']) box.write(`${zone}/b/big one.rs`, code(601));
  const run = box.run(script);
  assert.equal(run.status, 1);
  assert.deepEqual(lines(run.stderr).toSorted(), ['apps', 'crates', 'verticals'].map((zone) => `rs-file-lines: ${zone}/b/big one.rs has more than 600 code lines`));
});

test('crate-graph: members in order, then sorted unique edges without dev or third-party ones', (t) => {
  const box = guard(t, 'modules/ecosystem/rust/scripts/rs-crate-graph.sh');
  const dep = (name: string, kind: string | null = null) => ({ name, kind });
  const pkg = (name: string, dependencies: object[] = []) => ({ id: `id-${name}`, name, dependencies });
  const metadata = {
    packages: [
      pkg('zeta', [dep('alpha')]),
      pkg('beta', [dep('zeta'), dep('alpha', 'build'), dep('alpha'), dep('gamma', 'dev'), dep('serde')]),
      pkg('alpha'),
      pkg('gamma'),
      pkg('serde'),
    ],
    workspace_members: ['id-zeta', 'id-beta', 'id-alpha', 'id-gamma'],
  };
  const script = join(box.dir, 'scripts/rs-crate-graph.sh');
  assert.equal(box.run(script, [], { env: { CARGO_METADATA: JSON.stringify(metadata) } }).status, 0);
  assert.equal(
    box.run(join(box.bin, 'cat'), ['reports/crate-graph.mmd']).stdout,
    'graph LR\n  zeta\n  beta\n  alpha\n  gamma\n  beta --> alpha\n  beta --> zeta\n  zeta --> alpha\n',
  );
  assert.notEqual(box.run(script, [], { env: { CARGO_METADATA: '{}' } }).status, 0);
});

test('leaks: finds staged, unstaged and untracked secrets, and passes clean work', (t) => {
  const box = guard(t, 'core/scripts/leaks.sh');
  const scan = () => box.run(join(box.dir, 'scripts/leaks.sh')).status;
  box.write('a.txt', 'one\n');
  box.git('add', '-A');
  box.git('commit', '--quiet', '-m', 'x');
  assert.equal(scan(), 0);
  box.write('new file ñ.txt', 'clean\n');
  assert.equal(scan(), 0);
  box.write('new file ñ.txt', 'LEAK-MARK\n');
  assert.equal(scan(), 1);
  box.git('add', '-A');
  assert.equal(scan(), 1);
  box.git('commit', '--quiet', '-m', 'y');
  assert.equal(scan(), 0);
  box.write('a.txt', 'LEAK-MARK\n');
  assert.equal(scan(), 1);
  box.without('gitleaks');
  assert.match(box.run(join(box.dir, 'scripts/leaks.sh')).stderr, /gitleaks is not installed/);
});
