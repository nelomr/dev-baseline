import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import type { Manifest } from '../lib/manifest.ts';
import { folderSource, repoSource } from '../lib/presets.ts';

const root = resolve(import.meta.dirname, '../..');
const read = (path: string): string => readFileSync(join(root, path), 'utf8');
const sha = 'a'.repeat(40);

test('a repo source links the commit by its full sha', () => {
  assert.equal(repoSource('https://example.com/a/b', sha), `repo: https://example.com/a/b\n    sha: "${sha}"`);
});

test('a repo source rejects anything that is not a full sha', () => {
  for (const bad of ['', 'abc123', `${sha}a`, `x${sha}`, `${sha}\nx`]) {
    assert.throws(() => repoSource('https://example.com/a/b', bad), /full commit sha/);
  }
});

test('a folder source is a quoted path', () => {
  assert.equal(folderSource('/a b/c'), 'path: "/a b/c"');
});

test('guard: both presets hold the same policy and differ only in the schema', () => {
  const full = read('presets/baseline.yaml');
  assert.match(full, /^schema: spec-driven$/m);
  assert.equal(read('presets/baseline-lite.yaml'), full.replace('schema: spec-driven', 'schema: lite'));
});

test('guard: the node-ts template pins the OpenSpec version of the manifest', () => {
  const manifest = JSON.parse(read('baseline.json')) as Manifest;
  const template = JSON.parse(read('modules/ecosystem/node-ts/package.json.tmpl')) as { devDependencies: Record<string, string> };
  assert.equal(template.devDependencies['@fission-ai/openspec'], manifest.openspec.version);
});

test('guard: every source in the manifest exists and no OpenSpec skill is bundled', () => {
  const manifest = JSON.parse(read('baseline.json')) as Manifest;
  const files = Object.values(manifest.modules).flatMap((m) => m.files.map((f) => f.src));
  assert.deepEqual(files.filter((src) => !existsSync(join(root, src))), []);
  assert.deepEqual(files.filter((src) => src.includes('skills/openspec')), []);
  assert.deepEqual(readdirSync(join(root, 'core/.agents/skills')), ['baseline-adopt']);
});
