import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDir, idsOf, Repo } from './repo.ts';
import { Sandbox } from './sandbox.ts';

const NODE = 'node-ts';
const RUST = 'rust';
const CI = 'node-ts,github,knope';

// Without --run, and with no critical area.
const skips = ['core.openspec-drift', 'core.risk-mutate'];

for (const [name, modules, skipped] of [
  ['node-ts-min', NODE, [...skips, 'node-ts.stryker', 'node-ts.mutate-script']],
  ['rust-min', RUST, [...skips, 'rust.mutants', 'rust.mutate-script']],
  ['polyglot', 'node-ts,rust,github,knope,frontend', [...skips, 'node-ts.stryker', 'node-ts.mutate-script', 'rust.mutants', 'rust.mutate-script']],
] as const) {
  test(`${name}: a repo written by init passes every check`, (t) => {
    const run = new Repo(t, modules).stubSkills().check();
    assert.equal(run.code, 0, run.output);
    assert.deepEqual(run.lines('FAIL'), []);
    assert.deepEqual(idsOf(run.lines('SKIP')), skipped);
  });
}

test('stricter: tighter limits pass without a waiver', (t) => {
  const repo = new Repo(t, 'node-ts,rust').stubSkills();
  repo.replace('vite.config.ts', '{ max: 600,', '{ max: 500,');
  repo.replace('vite.config.ts', 'complexity: ["error", 8]', 'complexity: ["error", 6]');
  repo.replace('clippy.toml', 'too-many-lines-threshold = 60', 'too-many-lines-threshold = 40');
  const run = repo.check();
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.lines('WAIVED'), []);
});

const loosened: [id: string, path: string, from: string, to: string][] = [
  ['node-ts.lint-limits.complexity', 'vite.config.ts', 'complexity: ["error", 8]', 'complexity: ["error", 9]'],
  ['node-ts.lint-limits.max-depth', 'vite.config.ts', '"max-depth": ["error", 2]', '"max-depth": ["error", 3]'],
  ['node-ts.lint-limits.max-lines', 'vite.config.ts', '{ max: 600,', '{ max: 601,'],
  ['node-ts.lint-limits.max-statements', 'vite.config.ts', '["error", 25]', '["error", 26]'],
  ['node-ts.lint-limits.max-params', 'vite.config.ts', '"max-params": ["error", 5]', '"max-params": ["error", 6]'],
  [
    'node-ts.lint-limits.max-nested-callbacks',
    'vite.config.ts',
    '"max-nested-callbacks": ["error", 3]',
    '"max-nested-callbacks": ["error", 4]',
  ],
  ['rust.clippy-limits.cognitive-complexity', 'clippy.toml', 'complexity-threshold = 8', 'complexity-threshold = 9'],
  ['rust.clippy-limits.too-many-lines', 'clippy.toml', 'lines-threshold = 60', 'lines-threshold = 61'],
  ['rust.clippy-limits.too-many-arguments', 'clippy.toml', 'arguments-threshold = 5', 'arguments-threshold = 6'],
  ['node-ts.gitignore', '.gitignore', 'node_modules', 'elsewhere'],
  ['rust.gitignore', '.gitignore', 'target/', 'elsewhere/'],
  ['node-ts.hooks-path', 'package.json', 'core.hooksPath .githooks', 'core.hooksPath .husky'],
  ['core.check-file', 'scripts/check-file.sh', 'exit 1', 'exit 0'],
  ['core.hook-pre-commit-gitleaks', '.githooks/pre-commit', 'gitleaks git --pre-commit --staged', 'true'],
  ['claude.settings-deny', '.claude/settings.json', '"Edit(/.baseline.json)"', '"Edit(/other.json)"'],
  ['claude.settings-ask', '.claude/settings.json', '"Bash(git reset --hard*)"', '"Bash(git status)"'],
  ['core.policy-paths', 'scripts/agent-policy.json', '".baseline.json"', '"other.json"'],
  ['core.policy-script', 'scripts/agent-policy.sh', 'exit 3', 'exit 0'],
  ['codex.pre-hook', '.codex/hooks/pre-tool-use.sh', 'exit 2', 'exit 0'],
  ['codex.rules', '.codex/rules/baseline.rules', '["git", "stash"]', '["git", "status"]'],
  ['antigravity.hook-script', '.agents/hooks/antigravity.sh', 'decide deny', 'decide allow'],
  ['core.agents-md.scope', 'AGENTS.md', 'No own readings', 'Own readings'],
  ['claude.imports-agents-md', 'CLAUDE.md', '@AGENTS.md', ''],
  ['core.gitleaks-config', '.gitleaks.toml', 'useDefault = true', 'useDefault = false'],
  ['core.openspec-config', 'openspec/config.yaml', 'skillsScope: project', 'skillsScope: global'],
  ['core.openspec-config', 'openspec/config.yaml', '[baseline, baseline-lite]', '[baseline]'],
  ['core.skill-baseline-adopt', '.agents/skills/baseline-adopt/SKILL.md', 'Never weaken a gate', 'Weaken a gate'],
  ['core.hook-commit-msg', '.githooks/commit-msg', 'commitlint', 'true'],
];

for (const [id, path, from, to] of loosened) {
  test(`seeded failure: ${id}`, (t) => {
    const repo = new Repo(t, 'node-ts,rust').stubSkills();
    repo.replace(path, from, to);
    const run = repo.check();
    assert.equal(run.code, 1);
    assert.deepEqual(idsOf(run.lines('FAIL')), [id]);
  });
}

test('seeded failure: a missing file fails its own check', (t) => {
  const repo = new Repo(t, CI).stubSkills();
  repo.remove('tsconfig.base.json');
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['node-ts.tsconfig-base']);
});

test('no-skills: a repo where OpenSpec installed nothing fails for each skill', (t) => {
  const run = new Repo(t, NODE).check();
  assert.equal(run.code, 1);
  assert.deepEqual(idsOf(run.lines('FAIL')), [
    'core.skill-openspec',
    'core.skill-explore',
    'core.skill-propose',
    'core.skill-apply',
    'core.skill-verify',
    'core.skill-sync',
    'core.skill-archive',
    'claude.skill-link',
  ]);
});

function daysFromNow(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

const waiver = { policy: 'node-ts.tsconfig-base', reason: 'own compiler options', owner: 'human' };

test('waived: a valid waiver is printed with its reason and the check exits 0', (t) => {
  const repo = new Repo(t, NODE).stubSkills();
  repo.remove('tsconfig.base.json');
  repo.waive({ ...waiver, date: daysFromNow(-10), review_by: daysFromNow(100) });
  const run = repo.check();
  assert.equal(run.code, 0, run.output);
  assert.deepEqual(run.lines('WAIVED'), ['WAIVED node-ts.tsconfig-base: own compiler options']);
});

test('waiver-expired: the check and its waiver both fail', (t) => {
  const repo = new Repo(t, NODE).stubSkills();
  repo.remove('tsconfig.base.json');
  repo.waive({ ...waiver, date: daysFromNow(-100), review_by: daysFromNow(-1) });
  const run = repo.check();
  assert.equal(run.code, 1);
  assert.deepEqual(idsOf(run.lines('FAIL')), ['node-ts.tsconfig-base', 'waiver:node-ts.tsconfig-base']);
});

test('detected: a bare repo is audited without naming modules, as a report by severity', (t) => {
  const box = new Sandbox(t);
  box.write('Cargo.toml', '[workspace]\n');
  box.write('.codex/config.toml', '');
  const run = checkDir(box.dir);
  assert.equal(run.code, 1);
  assert.match(run.output, /^Modules \(detected\): core, codex, rust$/m);
  const report = checkDir(box.dir, '--report').output;
  assert.match(report, /^## Critical [^]*core\.hook-pre-commit-gitleaks[^]*^## Required [^]*^## Recommended [^]*^\| Policy \| codex \| Backstop \|$/m);
  assert.doesNotMatch(report, /undefined/);
});

const area = (tier: string, ...paths: string[]) => ({ default: 'standard', areas: { pay: { tier, paths } } });

test('risk: a critical area needs its mutation tooling at 100; a low one needs none', (t) => {
  const repo = new Repo(t, 'node-ts,rust').stubSkills();
  repo.write('src/pay/a.ts', '');
  repo.setBaseline({ risk: area('critical', 'src/pay/**') });
  assert.equal(repo.check().code, 0);
  repo.replace('stryker.config.mjs', 'break: 100', 'break: 99');
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['node-ts.stryker']);
  repo.remove('stryker.config.mjs');
  repo.remove('scripts/rs-mutate.sh');
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['node-ts.stryker', 'rust.mutate-script']);
  repo.setBaseline({ risk: area('low', 'src/pay/**') });
  const low = repo.check();
  assert.equal(low.code, 0, low.output);
  assert.match(low.output, /SKIP node-ts\.stryker: not applicable: no critical area/);
});

test('risk: an area whose code moved fails, and so does no map', (t) => {
  const repo = new Repo(t, 'rust').stubSkills();
  repo.setBaseline({ risk: area('critical', 'src/pay/**') });
  assert.match(repo.check().lines('FAIL').join(), /^FAIL core\.risk-map: area "pay": src\/pay\/\*\* matches no file/);
  repo.setBaseline({ risk: undefined });
  assert.deepEqual(idsOf(repo.check().lines('FAIL')), ['core.risk-map']);
});
