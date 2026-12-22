import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatJson } from '../lib/format-json.ts';

test('a short array stays on one line, a long one does not, and the result parses back', () => {
  const value = { a: ['x', 'y {z}'], b: { c: ['p'.repeat(50), 'q'.repeat(50)] }, d: {}, e: null, f: 1 };
  const text = formatJson(value);
  assert.deepEqual(JSON.parse(text), value);
  assert.match(text, /^ {2}"a": \["x", "y \{z\}"\],$/m);
  assert.match(text, /^ {4}"c": \[\n {6}"p+",\n {6}"q+"\n {4}\]$/m);
});

test('the limit is 100 columns, the comma included', () => {
  const fits = 'x'.repeat(100 - '  "a": [""],'.length);
  assert.equal(formatJson({ a: [fits], b: 1 }).split('\n')[1]?.length, 100);
  assert.equal(formatJson({ a: [`${fits}x`], b: 1 }).split('\n')[1], '  "a": [');
});
