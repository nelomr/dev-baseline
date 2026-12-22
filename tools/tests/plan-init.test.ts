import { test } from 'node:test';
import assert from 'node:assert/strict';
import { planInit } from '../lib/plan-init.ts';
import type { InitInput, InitPlan } from '../lib/plan-init.ts';
import type { FileEntry, Manifest } from '../lib/manifest.ts';

const copy = (src: string, dest: string): FileEntry => ({ src, dest, mode: 'copy' });
const template = (src: string, dest: string): FileEntry => ({ src, dest, mode: 'template' });

const manifest: Manifest = {
  version: '0.1.0',
  placeholders: ['PROJECT_NAME', 'PROJECT_CONTEXT', 'GATES', 'COMMANDS'],
  profiles: {
    core: {
      requires: [],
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
    'node-ts': {
      requires: ['core'],
      settingsFragment: 'profiles/node-ts/.claude/settings.node-ts.json',
      gates: 'profiles/node-ts/gates.md',
      gitignore: 'profiles/node-ts/gitignore',
      checks: [],
      files: [template('profiles/node-ts/package.json.tmpl', 'package.json')],
    },
    rust: {
      requires: ['core'],
      settingsFragment: 'profiles/rust/.claude/settings.rust.json',
      gates: 'profiles/rust/gates.md',
      gitignore: 'profiles/rust/gitignore',
      checks: [],
      files: [copy('profiles/rust/clippy.toml', 'clippy.toml')],
    },
    frontend: {
      requires: ['core', 'node-ts'],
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
  'profiles/node-ts/package.json.tmpl': '{ "name": "{{PROJECT_NAME}}" }\n',
  'profiles/node-ts/gates.md':
    '<!-- Injected -->\n<!-- GATES -->\n- ts gate\n<!-- COMMANDS -->\nTS: `vp check`\n',
  'profiles/node-ts/.claude/settings.node-ts.json': JSON.stringify({
    permissions: { deny: ['Edit(/vite.config.ts)'] },
  }),
  'profiles/rust/clippy.toml': 'cognitive-complexity-threshold = 8\n',
  'profiles/rust/gates.md':
    '<!-- Injected -->\n<!-- GATES -->\n- rust gate\n<!-- COMMANDS -->\nRust: `cargo fmt --check`\n',
  'profiles/rust/.claude/settings.rust.json': JSON.stringify({
    permissions: { deny: ['Edit(/clippy.toml)'] },
    env: { RUST_BACKTRACE: '1' },
  }),
  'profiles/frontend/src/App.vue': '<template />\n',
  'profiles/frontend/gates.md': '<!-- GATES -->\n- ui gate\n<!-- COMMANDS -->\nUI: `vp build`\n',
};

const readSource = (path: string): string => {
  const content = sources[path];
  if (content === undefined) throw new Error(`unexpected source read: ${path}`);
  return content;
};

const inputOf = (profiles: string[], existing: string[] = []): InitInput => ({
  manifest,
  profiles,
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

test('template-mode file: placeholders filled from values, GATES and COMMANDS from the selected profiles in profile order', () => {
  const plan = planInit(inputOf(['core', 'rust', 'node-ts']));
  assert.equal(
    contentOf(plan, 'CLAUDE.md'),
    [
      '# acme',
      'Acme is a demo.',
      'Commands: Rust: `cargo fmt --check`\nTS: `vp check`',
      '## Gates',
      '- rust gate\n- ts gate',
      'ci: ${{ github.ref }}',
      '',
    ].join('\n'),
  );
  assert.equal(contentOf(plan, 'package.json'), '{ "name": "acme" }\n');
});

test('GATES and COMMANDS are empty when no selected profile has gates', () => {
  const plan = planInit(inputOf(['core']));
  assert.equal(
    contentOf(plan, 'CLAUDE.md'),
    '# acme\nAcme is a demo.\nCommands: \n## Gates\n\nci: ${{ github.ref }}\n',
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

test('links each skill directory under .agents/skills into .claude/skills, once per skill', () => {
  const plan = planInit(inputOf(['core']));
  assert.deepEqual(byPath(plan.links), [
    { path: '.claude/skills/alpha', target: '../../.agents/skills/alpha' },
    { path: '.claude/skills/beta', target: '../../.agents/skills/beta' },
  ]);
});

test('writes .baseline.json with the manifest version and the profiles', () => {
  const plan = planInit(inputOf(['core', 'node-ts']));
  assert.equal(
    contentOf(plan, '.baseline.json'),
    JSON.stringify({ version: '0.1.0', profiles: ['core', 'node-ts'] }, null, 2) + '\n',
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
