import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractBlock } from '../lib/gates.ts';

const markdown = [
  '<!-- Injected by init into CLAUDE.md.tmpl -->',
  '<!-- GATES -->',
  '- rule one',
  '- rule two',
  '',
  '<!-- COMMANDS -->',
  'TS: `pnpm exec vp check`',
  '',
].join('\n');

test('returns the trimmed GATES text up to the next marker', () => {
  assert.equal(extractBlock(markdown, 'GATES'), '- rule one\n- rule two');
});

test('returns the trimmed COMMANDS text up to the end of the text', () => {
  assert.equal(extractBlock(markdown, 'COMMANDS'), 'TS: `pnpm exec vp check`');
});

test('returns an empty string when the block marker is absent', () => {
  assert.equal(extractBlock(markdown, 'GATES'), '- rule one\n- rule two');
  assert.equal(extractBlock('<!-- GATES -->\n- only gates\n', 'COMMANDS'), '');
  assert.equal(extractBlock('no markers at all', 'GATES'), '');
});
