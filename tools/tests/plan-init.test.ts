import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatJson } from '../lib/format-json.ts';
import { planInit } from '../lib/plan-init.ts';
import type { InitInput, InitPlan } from '../lib/plan-init.ts';
import type { FileEntry, Manifest } from '../lib/manifest.ts';

const copy = (src: string, dest: string): FileEntry => ({ src, dest, mode: 'copy' });
const template = (src: string, dest: string): FileEntry => ({ src, dest, mode: 'template' });

const manifest: Manifest = {
  version: '0.1.0',
  openspec: { version: '1.0.0', presets: 'https://example.com/a/b' },
  placeholders: ['PROJECT_NAME', 'PROJECT_CONTEXT', 'GATES', 'COMMANDS', 'VERSIONED_FILES', 'VERSION_COMMAND'],
  slots: { 'hooks.pre-commit': '.githooks/pre-commit' },
  aliases: {},
  enforcement: [],
  modules: {
    core: {
      dimension: 'core',
      requires: [],
      tasks: { leaks: 'leaks.sh' },
      settingsFragment: null,
      checks: [],
      files: [
        copy('core/notes.txt', 'notes.txt'),
        copy('core/.claude/settings.json', '.claude/settings.json'),
        copy('core/.gitignore', '.gitignore'),
        template('core/CLAUDE.md.tmpl', 'CLAUDE.md'),
        copy('core/.agents/skills/.openspec-target', '.agents/skills/.openspec-target'),
        copy('core/.agents/skills/alpha/SKILL.md', '.agents/skills/alpha/SKILL.md'),
        copy('core/.agents/skills/alpha/refs/extra.md', '.agents/skills/alpha/refs/extra.md'),
        copy('core/.agents/skills/beta/SKILL.md', '.agents/skills/beta/SKILL.md'),
      ],
    },
    claude: { dimension: 'agent', requires: ['core'], settingsFragment: null, checks: [], files: [] },
    'node-ts': {
      dimension: 'ecosystem',
      requires: ['core'],
      tasks: { check: 'vp check', mutate: 'pnpm mutate {area}' },
      release: { versionFile: 'package.json', versionCommand: 'jq v' },
      settingsFragment: 'profiles/node-ts/.claude/settings.node-ts.json',
      gates: 'profiles/node-ts/gates.md',
      gitignore: 'profiles/node-ts/gitignore',
      checks: [],
      files: [template('profiles/node-ts/package.json.tmpl', 'package.json'), template('profiles/node-ts/release.tmpl', 'release.toml')],
    },
    rust: {
      dimension: 'ecosystem',
      requires: ['core'],
      tasks: { check: 'cargo fmt --check' },
      release: { versionFile: 'Cargo.toml', versionCommand: 'sed v' },
      settingsFragment: 'profiles/rust/.claude/settings.rust.json',
      gates: 'profiles/rust/gates.md',
      gitignore: 'profiles/rust/gitignore',
      checks: [],
      files: [copy('profiles/rust/clippy.toml', 'clippy.toml')],
    },
    frontend: {
      dimension: 'frontend',
      requires: ['core', 'node-ts'],
      packageJson: 'profiles/frontend/package.part.json',
      settingsFragment: null,
      gates: 'profiles/frontend/gates.md',
      checks: [],
      files: [copy('profiles/frontend/src/App.vue', 'src/App.vue')],
    },
  },
};

const coreSettings = {
  hooks: { PostToolUse: [{ matcher: 'Edit', hooks: [{ type: 'command', command: 'gate.sh' }] }] },
  permissions: { deny: ['Bash(git stash *)'], ask: ['Bash(git clean *)'] },
};

const sources: Record<string, string> = {
  'core/notes.txt': 'plain notes\n',
  'core/.gitignore': '.env\n',
  'profiles/node-ts/gitignore': 'node_modules\n',
  'profiles/rust/gitignore': 'target/\n',
  'core/.claude/settings.json': JSON.stringify(coreSettings, null, 2) + '\n',
  'core/CLAUDE.md.tmpl':
    '# {{PROJECT_NAME}}\n{{PROJECT_CONTEXT}}\nCommands: {{COMMANDS}}\n## Gates\n{{GATES}}\nci: ${{ github.ref }}\n',
  'core/.agents/skills/.openspec-target': 'target\n',
  'core/.agents/skills/alpha/SKILL.md': 'alpha skill\n',
  'core/.agents/skills/alpha/refs/extra.md': 'alpha extra\n',
  'core/.agents/skills/beta/SKILL.md': 'beta skill\n',
  'profiles/node-ts/release.tmpl': 'files = [{{VERSIONED_FILES}}]\nrun = {{VERSION_COMMAND}}\n',
  'profiles/node-ts/package.json.tmpl': '{ "name": "{{PROJECT_NAME}}" }\n',
  'profiles/node-ts/gates.md':
    '<!-- Injected -->\n<!-- GATES -->\n- ts gate\n',
  'profiles/node-ts/.claude/settings.node-ts.json': JSON.stringify({
    permissions: { deny: ['Edit(/vite.config.ts)'] },
  }),
  'profiles/rust/clippy.toml': 'cognitive-complexity-threshold = 8\n',
  'profiles/rust/gates.md':
    '<!-- Injected -->\n<!-- GATES -->\n- rust gate\n',
  'profiles/rust/.claude/settings.rust.json': JSON.stringify({
    permissions: { deny: ['Edit(/clippy.toml)'] },
    env: { RUST_BACKTRACE: '1' },
  }),
  'profiles/frontend/package.part.json': '{ "scripts": { "ui": "x" }, "devDependencies": { "b": "2", "a": "1" } }',
  'profiles/frontend/src/App.vue': '<template />\n',
  'profiles/frontend/gates.md': '<!-- GATES -->\n- ui gate\n',
};

const readSource = (path: string): string => {
  const content = sources[path];
  if (content === undefined) throw new Error(`unexpected source read: ${path}`);
  return content;
};

const inputOf = (modules: string[], existing: string[] = []): InitInput => ({
  manifest,
  modules,
  values: { PROJECT_NAME: 'acme', PROJECT_CONTEXT: 'Acme is a demo.' },
  readSource,
  targetHas: (path) => existing.includes(path),
});

const contentOf = (plan: InitPlan, dest: string): string | undefined =>
  plan.writes.find((w) => w.dest === dest)?.content;

const byPath = (links: InitPlan['links']) => [...links].sort((a, b) => a.path.localeCompare(b.path));

test('copy-mode file: one write at dest with the source content', () => {
  const plan = planInit(inputOf(['core']));
  assert.equal(plan.writes.filter((w) => w.dest === 'notes.txt').length, 1);
  assert.equal(contentOf(plan, 'notes.txt'), 'plain notes\n');
});

test('template-mode file: placeholders filled from values, GATES and COMMANDS from the selected modules in order', () => {
  const plan = planInit(inputOf(['core', 'rust', 'node-ts']));
  assert.equal(
    contentOf(plan, 'CLAUDE.md'),
    [
      '# acme',
      'Acme is a demo.',
      'Commands: - `leaks`: `leaks.sh`',
      '- `check`: `cargo fmt --check`, `vp check`',
      '- `mutate`: `pnpm mutate {area}`',
      '## Gates',
      '- rust gate\n- ts gate',
      'ci: ${{ github.ref }}',
      '',
    ].join('\n'),
  );
  assert.equal(contentOf(plan, 'package.json'), '{ "name": "acme" }\n');
});

test('GATES is empty when no selected module has gates', () => {
  const plan = planInit(inputOf(['core']));
  assert.equal(
    contentOf(plan, 'CLAUDE.md'),
    '# acme\nAcme is a demo.\nCommands: - `leaks`: `leaks.sh`\n## Gates\n\nci: ${{ github.ref }}\n',
  );
});

test('a dest the target already has is reported in conflicts and not written', () => {
  const plan = planInit(inputOf(['core'], ['notes.txt']));
  assert.deepEqual(plan.conflicts, ['notes.txt']);
  assert.equal(contentOf(plan, 'notes.txt'), undefined);
  assert.equal(contentOf(plan, 'CLAUDE.md') !== undefined, true);
});

test('settings.json is core settings merged with every selected profile fragment', () => {
  const plan = planInit(inputOf(['core', 'node-ts', 'rust']));
  const written = contentOf(plan, '.claude/settings.json');
  assert.notEqual(written, undefined);
  assert.equal(written?.endsWith('\n'), true);
  const parsed = JSON.parse(written ?? '');
  assert.deepEqual(parsed, {
    hooks: coreSettings.hooks,
    permissions: {
      deny: ['Bash(git stash *)', 'Edit(/vite.config.ts)', 'Edit(/clippy.toml)'],
      ask: ['Bash(git clean *)'],
    },
    env: { RUST_BACKTRACE: '1' },
  });
  assert.equal(written, JSON.stringify(parsed, null, 2) + '\n');
});

test('settings.json ignores fragments of profiles that are not selected', () => {
  const plan = planInit(inputOf(['core', 'node-ts']));
  const parsed = JSON.parse(contentOf(plan, '.claude/settings.json') ?? 'null');
  assert.deepEqual(parsed?.permissions?.deny, ['Bash(git stash *)', 'Edit(/vite.config.ts)']);
  assert.equal(parsed?.env, undefined);
});

test('with claude, links each skill directory under .agents/skills into .claude/skills, once per skill', () => {
  assert.deepEqual(planInit(inputOf(['core'])).links, []);
  const plan = planInit(inputOf(['core', 'claude']));
  assert.deepEqual(byPath(plan.links), [
    { path: '.claude/skills/alpha', target: '../../.agents/skills/alpha' },
    { path: '.claude/skills/beta', target: '../../.agents/skills/beta' },
  ]);
});

test('writes .baseline.json with the version, modules, tasks and slots; one command per ecosystem', () => {
  const plan = planInit(inputOf(['core', 'node-ts']));
  assert.equal(
    contentOf(plan, '.baseline.json'),
    formatJson({
      version: '0.1.0',
      modules: ['core', 'node-ts'],
      tasks: { leaks: 'leaks.sh', check: 'vp check', mutate: 'pnpm mutate {area}' },
      slots: { 'hooks.pre-commit': '.githooks/pre-commit' },
      risk: { default: 'standard', areas: {} },
    }),
  );
});

test('plans only the files of the selected profiles', () => {
  const plan = planInit(inputOf(['core', 'node-ts']));
  assert.equal(contentOf(plan, 'package.json') !== undefined, true);
  assert.equal(contentOf(plan, 'src/App.vue'), undefined);
  assert.equal(contentOf(plan, 'clippy.toml'), undefined);

  const withFrontend = planInit(inputOf(['core', 'node-ts', 'frontend']));
  assert.equal(contentOf(withFrontend, 'src/App.vue'), '<template />\n');
});

test('.gitignore is the core one followed by the part of each selected profile', () => {
  assert.equal(contentOf(planInit(inputOf(['core'])), '.gitignore'), '.env\n');
  assert.equal(contentOf(planInit(inputOf(['core', 'rust', 'node-ts'])), '.gitignore'), '.env\n\ntarget/\n\nnode_modules\n');
});

test('.baseline.json lists the commands of a task when several ecosystems have one', () => {
  const parsed = JSON.parse(contentOf(planInit(inputOf(['core', 'node-ts', 'rust'])), '.baseline.json') ?? '');
  assert.deepEqual(parsed.tasks.check, ['vp check', 'cargo fmt --check']);
});

test('package.json is merged with the part of each module, dependencies sorted', () => {
  const plain = contentOf(planInit(inputOf(['core', 'node-ts'])), 'package.json');
  assert.equal(plain, '{ "name": "acme" }\n');
  const merged = contentOf(planInit(inputOf(['core', 'node-ts', 'frontend'])), 'package.json');
  const expected = { name: 'acme', scripts: { ui: 'x' }, devDependencies: { a: '1', b: '2' } };
  assert.equal(merged, JSON.stringify(expected, null, 2) + '\n');
});

test('the version files of every ecosystem are listed; the first one gives the version', () => {
  const plan = planInit(inputOf(['core', 'node-ts', 'rust']));
  assert.equal(contentOf(plan, 'release.toml'), 'files = ["package.json", "Cargo.toml"]\nrun = jq v\n');
});

test('the policy of every module reaches each agent file and AGENTS.md takes the rules', () => {
  const withPolicy: Manifest = {
    ...manifest,
    placeholders: ['OWNER_RULES'],
    modules: {
      core: { dimension: 'core', requires: [], settingsFragment: null, checks: [], policy: 'p/core', files: [
        copy('p/core', 'scripts/agent-policy.json'),
        copy('p/settings', '.claude/settings.json'),
        copy('p/rules', '.codex/rules/baseline.rules'),
        copy('p/owners', '.github/CODEOWNERS'),
        template('p/agents', 'AGENTS.md'),
      ] },
      extra: { dimension: 'x', requires: [], settingsFragment: null, checks: [], policy: 'p/extra', rules: 'p/md', files: [] },
    },
  };
  const parts: Record<string, string> = {
    'p/core': '{"commands":{"deny":["git stash *"],"ask":["git clean *"]},"paths":["a/**"]}',
    'p/extra': '{"commands":{"deny":["bad *"]},"paths":["b.toml"]}',
    'p/settings': '{"permissions":{"deny":[],"ask":[]}}',
    'p/rules': '# head\n', 'p/owners': '# owners\n', 'p/agents': 'x\n{{OWNER_RULES}}y\n', 'p/md': 'mine\n',
  };
  const plan = planInit({ ...inputOf(['core', 'extra']), manifest: withPolicy, readSource: (path) => parts[path] ?? '' });
  assert.deepEqual(JSON.parse(contentOf(plan, 'scripts/agent-policy.json') ?? ''), {
    commands: { deny: ['git stash *', 'bad *'], ask: ['git clean *'] },
    paths: ['a/**', 'b.toml'],
  });
  assert.deepEqual(JSON.parse(contentOf(plan, '.claude/settings.json') ?? '').permissions, {
    deny: ['Bash(git stash *)', 'Bash(bad *)', 'Edit(/a/**)', 'Edit(/b.toml)'],
    ask: ['Bash(git clean *)'],
  });
  assert.match(contentOf(plan, '.codex/rules/baseline.rules') ?? '', /^# head\n[^]*\["bad"\]/);
  assert.equal(contentOf(plan, '.github/CODEOWNERS'), '# owners\n# /a/ @OWNER\n# /b.toml @OWNER\n');
  assert.equal(contentOf(plan, 'AGENTS.md'), 'x\nmine\ny\n');
});

test("the project's own tasks are the ones in the commands, and each file says who owns it", () => {
  const plan = planInit({ ...inputOf(['core']), tasks: { leaks: 'pnpm leaks' } });
  assert.match(contentOf(plan, 'CLAUDE.md') ?? '', /Commands: - `leaks`: `pnpm leaks`/);
  assert.equal(plan.writes.find((w) => w.dest === 'notes.txt')?.own, 'managed');
});
