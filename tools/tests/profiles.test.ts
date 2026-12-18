import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveProfiles } from '../lib/profiles.ts';
import { UnknownProfileError } from '../lib/manifest.ts';
import type { Manifest, Profile } from '../lib/manifest.ts';

const profile = (requires: string[]): Profile => ({
  requires,
  files: [],
  settingsFragment: null,
  checks: [],
});

const manifest: Manifest = {
  version: '0.1.0',
  placeholders: [],
  profiles: {
    core: profile([]),
    'node-ts': profile(['core']),
    rust: profile(['core']),
    ci: profile(['core', 'node-ts']),
    frontend: profile(['core', 'node-ts']),
  },
};

test('adds required profiles transitively, dependencies before dependents', () => {
  assert.deepEqual(resolveProfiles(manifest, ['ci']), ['core', 'node-ts', 'ci']);
});

test('lists each profile once when several requests share dependencies', () => {
  assert.deepEqual(resolveProfiles(manifest, ['frontend', 'ci']), [
    'core',
    'node-ts',
    'frontend',
    'ci',
  ]);
});

test('keeps dependencies first even when the dependent is requested before its dependency', () => {
  assert.deepEqual(resolveProfiles(manifest, ['ci', 'node-ts']), ['core', 'node-ts', 'ci']);
});

test('throws UnknownProfileError for a name not in the manifest', () => {
  assert.throws(() => resolveProfiles(manifest, ['core', 'nope']), UnknownProfileError);
});
