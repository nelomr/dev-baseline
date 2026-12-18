import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fillPlaceholders } from '../lib/placeholders.ts';
import { MissingPlaceholderError } from '../lib/manifest.ts';

test('replaces every occurrence of each listed placeholder', () => {
  const text = '# {{PROJECT_NAME}}\n{{PROJECT_NAME}} uses {{GATES}}';
  const out = fillPlaceholders(text, { PROJECT_NAME: 'acme', GATES: 'g1' }, [
    'PROJECT_NAME',
    'GATES',
  ]);
  assert.equal(out, '# acme\nacme uses g1');
});

test('leaves GitHub expressions and placeholders outside the names list untouched', () => {
  const text = 'ref: ${{ github.ref }} os: ${{ matrix.os }} other: {{OTHER}} name: {{PROJECT_NAME}}';
  const out = fillPlaceholders(text, { PROJECT_NAME: 'acme', OTHER: 'x' }, ['PROJECT_NAME']);
  assert.equal(
    out,
    'ref: ${{ github.ref }} os: ${{ matrix.os }} other: {{OTHER}} name: acme',
  );
});

test('throws MissingPlaceholderError when a listed placeholder has no value', () => {
  assert.throws(
    () => fillPlaceholders('{{PROJECT_NAME}} {{COMMANDS}}', { PROJECT_NAME: 'acme' }, [
      'PROJECT_NAME',
      'COMMANDS',
    ]),
    MissingPlaceholderError,
  );
});
