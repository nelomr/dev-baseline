import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolveModules } from '../lib/modules.ts';
import { IncompatibleModulesError, UnknownModuleError } from '../lib/manifest.ts';
import type { Manifest, Module } from '../lib/manifest.ts';

const module = (dimension: string, requires: string[] = [], needs: string[] = []): Module => ({
  dimension,
  requires,
  needs,
  files: [],
  settingsFragment: null,
  checks: [],
});

const manifest: Manifest = {
  version: '0.1.0',
  openspec: { version: '1.0.0', presets: 'https://example.com/a/b' },
  placeholders: [],
  slots: {},
  aliases: { ci: ['github', 'knope'] },
  modules: {
    core: module('core'),
    'node-ts': module('ecosystem'),
    rust: module('ecosystem'),
    github: module('ci'),
    knope: module('release', [], ['ecosystem']),
    changesets: module('release', ['node-ts']),
    frontend: module('frontend', ['node-ts']),
  },
};
const resolve = (...names: string[]) => resolveModules(manifest, names);

test('core always comes first, then required modules before the ones that need them', () => {
  assert.deepEqual(resolve(), ['core']);
  assert.deepEqual(resolve('frontend'), ['core', 'node-ts', 'frontend']);
});

test('each module is listed once', () => {
  assert.deepEqual(resolve('frontend', 'changesets', 'core', 'node-ts'), ['core', 'node-ts', 'frontend', 'changesets']);
});

test('an alias expands to its modules', () => {
  assert.deepEqual(resolve('node-ts', 'ci'), ['core', 'node-ts', 'github', 'knope']);
});

test('an unknown name is refused, inherited object keys included', () => {
  assert.throws(() => resolve('nope'), UnknownModuleError);
  assert.throws(() => resolve('constructor'), UnknownModuleError);
});

test('two release modules are refused, two ecosystems are not', () => {
  assert.throws(() => resolve('node-ts', 'knope', 'changesets'), IncompatibleModulesError);
  assert.deepEqual(resolve('rust', 'node-ts'), ['core', 'rust', 'node-ts']);
});

test('a module that needs an ecosystem is refused without one, whatever the order', () => {
  assert.throws(() => resolve('knope'), /knope needs one ecosystem module/);
  assert.deepEqual(resolve('knope', 'rust'), ['core', 'knope', 'rust']);
});
