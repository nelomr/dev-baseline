import { test } from 'node:test';
import assert from 'node:assert/strict';
import { codexRules, mergePolicies } from '../lib/policy.ts';

test('codex: a glob at the end becomes a prefix; one in the middle is left to the hook; no rule twice', () => {
  const policy = mergePolicies(['{"commands":{"deny":["git stash","git stash *"],"ask":["git reset --hard*","git push * --force*"]}}']);
  const rules = codexRules(policy);
  assert.deepEqual([...rules.matchAll(/pattern = (.*),\n    decision = "(\w+)"/g)].map((m) => [m[1], m[2]]), [
    ['["git", "stash"]', 'forbidden'],
    ['["git", "reset", "--hard"]', 'prompt'],
  ]);
});
