import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { detectModules, withAgents } from '../lib/detect.ts';
import type { Manifest } from '../lib/manifest.ts';

const manifest = JSON.parse(readFileSync(join(resolve(import.meta.dirname, '../..'), 'baseline.json'), 'utf8')) as Manifest;
const detect = (...paths: string[]): string[] => detectModules(manifest, (path) => paths.includes(path));

test('modules come from the files of the repository', () => {
  assert.deepEqual(detect('Cargo.toml', '.codex'), ['codex', 'rust']);
  assert.deepEqual(detect('package.json', '.github/workflows', '.changeset/config.json', 'CLAUDE.md'), [
    'claude', 'node-ts', 'github', 'changesets',
  ]);
  assert.deepEqual(detect(), []);
});

test('two release tools give one, and a module without what it needs is left out', () => {
  assert.deepEqual(detect('package.json', '.github/workflows', 'knope.toml', '.changeset/config.json'), ['node-ts', 'github', 'knope']);
  assert.deepEqual(detect('knope.toml'), []);
});

test('agents are added only when none is named', () => {
  assert.deepEqual(withAgents(manifest, ['rust'], ['claude', 'node-ts']), ['rust', 'claude']);
  assert.deepEqual(withAgents(manifest, ['codex'], ['claude']), ['codex']);
});
