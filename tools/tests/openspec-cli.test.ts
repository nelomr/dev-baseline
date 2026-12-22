import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseAgents, profileConfig, SKILLS } from '../lib/openspec-cli.ts';

test('agents: a comma-separated list, trimmed', () => {
  assert.deepEqual(parseAgents('claude, codex,antigravity'), ['claude', 'codex', 'antigravity']);
});

test('agents: an unknown name, an empty list and an empty entry are refused', () => {
  for (const bad of ['cursor', 'claude,all', '', 'claude,']) assert.throws(() => parseAgents(bad), /claude, codex, antigravity/);
});

test('the temporary profile names the six workflows the process docs use', () => {
  assert.deepEqual(JSON.parse(profileConfig()), {
    featureFlags: {},
    profile: 'custom',
    workflows: ['propose', 'explore', 'apply', 'sync', 'archive', 'verify'],
  });
  assert.equal(SKILLS.length, 7);
});
