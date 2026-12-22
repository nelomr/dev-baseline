// The `mutate` command of each ecosystem, with a stub in place of the mutation tool.

import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync } from 'node:fs';
import { join } from 'node:path';
import { Repo } from './repo.ts';
import { Sandbox } from './sandbox.ts';

const risk = {
  default: 'standard',
  areas: {
    pay: { tier: 'critical', paths: ['src/pay/**', '!src/pay/types.rs'] },
    ui: { tier: 'standard', paths: ['src/ui/**'] },
    text: { tier: 'low', paths: ['src/text/**'] },
  },
};

function rust(t: TestContext) {
  const repo = new Repo(t, 'rust');
  repo.setBaseline({ risk });
  const box = new Sandbox(t, repo.dir);
  box.tool('cargo', '#!/bin/sh\nprintf "[%s]" "$@"\nexit "${EXIT:-0}"\n');
  return (area: string, exit = '0') => box.run(join(box.dir, 'scripts/rs-mutate.sh'), [area], { env: { EXIT: exit } });
}

test('rust: the files of the area, a survivor fails only a critical one, a broken run always fails', (t) => {
  const mutate = rust(t);
  assert.equal(mutate('pay').stdout, '[mutants][--file][src/pay/**][--exclude][src/pay/types.rs]');
  assert.deepEqual(['2', '3', '4'].map((exit) => mutate('pay', exit).status), [2, 3, 4]);
  assert.deepEqual(['0', '2', '3', '4', '1'].map((exit) => mutate('ui', exit).status), [0, 0, 0, 4, 1]);
  assert.equal(mutate('text').stdout + mutate('nope').stdout, '');
  assert.equal(mutate('text').status, 2);
  assert.match(mutate('nope').stderr, /Known areas: pay, text, ui/);
});

test('node-ts: the files of the area; the shipped config breaks at 100, or only reports in a standard one', (t) => {
  const repo = new Repo(t, 'node-ts');
  repo.setBaseline({ risk });
  const config = `import c from '${join(repo.dir, 'stryker.config.mjs')}'; console.log(c.thresholds.break, process.argv.slice(2).join(' '))`;
  repo.write('node_modules/.bin/stub.mjs', config);
  repo.write('node_modules/.bin/stryker', `#!/bin/sh\nexec "${process.execPath}" "$(dirname "$0")/stub.mjs" "$@"\n`);
  chmodSync(join(repo.dir, 'node_modules/.bin/stryker'), 0o755);
  const mutate = (area: string) => spawnSync(process.execPath, [join(repo.dir, 'scripts/mutate.ts'), area], { encoding: 'utf8' });
  assert.equal(mutate('pay').stdout, '100 run --mutate src/pay/**,!src/pay/types.rs\n');
  assert.equal(mutate('ui').stdout, 'null run --mutate src/ui/**\n');
  assert.deepEqual(['text', 'nope', 'constructor'].map((area) => mutate(area).status), [2, 2, 2]);
  assert.match(mutate('nope').stderr, /Known areas: pay, ui, text/);
});
