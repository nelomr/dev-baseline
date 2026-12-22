import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderCi } from '../lib/render-ci.ts';

const skeleton = 'jobs:\n{{CI_CHANGES}}{{CI_JOBS}}  leaks:\n    x: 1\n{{CI_RELEASE}}';
const node = { name: 'node', job: '  node:\n    {{CI_GATE}}\n    run: n\n', match: '^src/', ignore: "\\.rs$" };
const rust = { name: 'rust', job: '  rust:\n    {{CI_GATE}}\n    run: r\n', match: "\\.rs$" };
const release = '  release:\n    needs: [{{CI_NEEDS}}]\n';

test('no ecosystem: only the guards', () => {
  assert.equal(renderCi({ skeleton, ecosystems: [] }), 'jobs:\n  leaks:\n    x: 1\n');
});

test('one ecosystem: its job has no gate and there is no changes job', () => {
  assert.equal(
    renderCi({ skeleton, ecosystems: [node], release }),
    'jobs:\n  node:\n    run: n\n\n  leaks:\n    x: 1\n\n  release:\n    needs: [node, leaks, baseline]\n',
  );
});

test('two ecosystems: a changes job decides, and a failed decision runs the jobs', () => {
  const text = renderCi({ skeleton, ecosystems: [node, rust], release });
  assert.match(text, /^  changes:$/m);
  assert.match(text, /^      node: \$\{\{ steps\.paths\.outputs\.node \}\}$/m);
  assert.match(text, /^    needs: \[changes\]\n    if: \$\{\{ !cancelled\(\) && needs\.changes\.outputs\.rust != 'false' \}\}\n    run: r$/m);
  assert.match(text, /needs: \[changes, node, rust, leaks, baseline\]/);
  assert.match(text, /printf '%s\\n' "\$files" \| grep -Ev '\\\.rs\$' \| grep -Eq '\^src\/' \|\| node=false/);
  assert.match(text, /printf '%s\\n' "\$files" \| grep -Eq '\\\.rs\$' \|\| rust=false/);
  assert.doesNotMatch(text, /\{\{CI_/);
});
