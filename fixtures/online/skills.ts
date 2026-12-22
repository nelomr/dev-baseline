// Installs the real OpenSpec skills, so it needs the network. Not named *.test.ts on purpose: the offline
// suite skips it, and `npm run test:skills` runs it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { idsOf, Repo } from '../repo.ts';

test('skills: installed for three agents, then edited, then deleted', (t) => {
  const repo = new Repo(t, 'node-ts,github,changesets');
  const config = readFileSync(join(repo.dir, 'openspec/config.yaml'), 'utf8');
  repo.skills('claude,codex,antigravity');
  assert.equal(readFileSync(join(repo.dir, 'openspec/config.yaml'), 'utf8'), config);

  const clean = repo.check('--run');
  assert.equal(clean.code, 0, clean.output);
  assert.equal(idsOf(clean.lines('SKIP')).includes('core.openspec-drift'), false);

  const skill = '.agents/skills/openspec-propose/SKILL.md';
  const original = readFileSync(join(repo.dir, skill), 'utf8');
  repo.write(skill, `${original}\nA project rule.\n`);
  const edited = repo.check('--run');
  assert.deepEqual(idsOf(edited.lines('FAIL')), ['core.openspec-drift']);
  assert.match(edited.output, /pending: update \.agents\/skills\/openspec-propose\/SKILL\.md/);

  repo.write(skill, original);
  rmSync(join(repo.dir, '.agents/skills/openspec-verify-change'), { recursive: true });
  assert.ok(idsOf(repo.check('--run').lines('FAIL')).includes('core.skill-verify'));
});

test('presets: a new change follows the baseline policy, and lite skips specs', (t) => {
  const repo = new Repo(t, 'rust');
  repo.openspec('new', 'change', 'full');
  repo.openspec('new', 'change', 'small', '--preset', 'baseline-lite');
  const meta = (name: string): string => readFileSync(join(repo.dir, `openspec/changes/${name}/.openspec.yaml`), 'utf8');
  assert.match(meta('full'), /^preset: baseline$/m);
  assert.match(meta('small'), /^preset: baseline-lite$/m);
  assert.match(meta('small'), /^skip_specs: true$/m);
  assert.match(repo.openspec('instructions', 'proposal', '--change', 'small'), /Keep scope to one PR/);
});
