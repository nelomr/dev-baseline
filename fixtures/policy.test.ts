// The agent policy and the hook of each agent, in a repository written by init and with no Node in PATH.

import { test } from 'node:test';
import type { TestContext } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Repo } from './repo.ts';
import { Sandbox } from './sandbox.ts';

const ALLOW = '#[' + 'allow(dead_code)]';

function repo(t: TestContext, modules = 'rust'): Sandbox {
  const box = new Sandbox(t, new Repo(t, modules).dir);
  box.git('init', '--quiet');
  return box;
}

const policy = (box: Sandbox, args: string[], input = '') => box.run(join(box.dir, 'scripts/agent-policy.sh'), args, { input });
const decision = (text: string): string => text.split('\t')[0]?.trim() ?? '';

test('commands: denied and asked for, also in chains, wrappers and nested shells', (t) => {
  const box = repo(t);
  const cases: [expected: string, command: string][] = [
    ['deny', 'git stash'],
    ['deny', 'ls && git -C sub stash pop'],
    ['deny', 'FOO=1 sudo /usr/bin/git --no-pager "stash" list'],
    ['deny', 'bash -lc "cd x; git stash"'],
    ['deny', 'echo "$(git stash)"'],
    ['deny', 'cd a\ngit stash'],
    ['deny', 'echo "`git stash`"'],
    ['deny', 'x=`ls` git stash'],
    ['deny', 'cat <<-EOF\n\tx\n\tEOF\ngit stash'],
    ['deny', 'echo a#b; git stash'],
    ['', 'echo "`ls`; git stash; x"'],
    ['', 'echo "`ls` git stash"'],
    ['deny', '(cd a; git stash)'],
    ['deny', 'bash -c "echo $(echo "a"); git stash"'],
    ['', 'echo "$(ls) git stash"'],
    ['deny', 'A=$(ls) git stash'],
    ['deny', 'git stash $(ls'],
    ['deny', 'git clean -fd && git stash'],
    ['deny', "eval 'git stash'"],
    ['ask', 'git reset --hard HEAD~1'],
    ['ask', 'git -c a=b clean -fd'],
    ['ask', 'git push origin main --force'],
    ['ask', 'git push origin +main'],
    ['ask', 'if true; then git checkout HEAD -- a; fi'],
    ['', 'git status'],
    ['', 'git commit -m "never git stash; git clean -fd"'],
    ['', "grep -rn 'git stash' docs"],
    ['', 'git push origin main'],
    ['ask', 'git push -f'],
    ['ask', 'git push -uf origin main'],
    ['ask', 'git push origin :feature'],
    ['ask', 'git push -d origin x'],
    ['ask', 'git push origin -d x'],
    ['ask', 'git push +main'],
    ['ask', 'git push --mirror'],
    ['ask', 'git push --prune origin'],
    ['ask', 'git reset HEAD~1 --hard'],
    ['ask', 'git reset -q --hard'],
    ['ask', 'git checkout HEAD .'],
    ['ask', 'git checkout HEAD src/a.rs'],
    ['ask', 'git checkout -q HEAD a'],
    ['ask', 'git checkout ./'],
    ['ask', 'git checkout -f'],
    ['ask', 'git checkout --force main'],
    ['ask', 'git switch --force main'],
    ['ask', 'git switch main --discard-changes'],
    ['ask', 'git branch -Df x'],
    ['ask', 'git branch -rd origin/x'],
    ['ask', 'git branch -q -D x'],
    ['ask', 'git gc'],
    ['ask', 'git prune'],
    ['ask', 'git worktree prune'],
    ['ask', 'git config --global --unset a.b'],
    ['ask', 'nice -n 5 git gc'],
    ['ask', 'git branch --merged | xargs -n 1 git branch -d'],
    ['ask', 'ls | xargs -I{} git rm {}'],
    ['ask', 'find . -name x -exec git rm {} \\;'],
    ['ask', 'git -c user.name="A B" clean -fd'],
    ['ask', '2>/dev/null git clean -fd'],
    ['ask', 'git submodule foreach \'git clean -fd\''],
    ['ask', 'git submodule foreach --recursive git clean -fd'],
    ['ask', 'ls # don\'t\ngit clean -fd'],
    ['deny', 'timeout 60 git stash'],
    ['deny', 'timeout -k 5 1m git stash'],
    ['deny', 'sudo -u me git stash'],
    ['deny', 'env -i A=1 git stash'],
    ['deny', 'time -p git stash'],
    ['deny', 'git -C "my dir" stash'],
    ['deny', 'git -C my\\ dir stash'],
    ['deny', 'FOO="a b" git stash'],
    ['deny', 'git stash>/dev/null'],
    ['deny', 'git stash 2>&1 | cat'],
    ['deny', 'foo() { git stash; }'],
    ['deny', '# it\'s fine\ngit stash'],
    ['deny', 'bash <<EOF\ngit stash\nEOF'],
    ['deny', 'cat <<EOF | sh -s\ngit stash\nEOF'],
    ['deny', 'cat <<A\nx\nA\ngit stash'],
    ['', 'git commit -F - <<\'EOF\'\nfeat: x\n\ngit stash is denied\nEOF'],
    ['', 'cat > notes.md <<\'EOF\'\ngit stash\nEOF\nls'],
    ['', 'gh pr create --body "$(cat <<\'EOF\'\nUse `git stash` never\ngit clean -fd\nEOF\n)"'],
    ['', 'cat <<-EOF\n\tgit stash\n\tEOF\nls'],
    ['', 'git checkout -b x HEAD'],
    ['', 'git checkout main'],
    ['', 'git branch -a'],
    ['', 'git push -u origin main'],
    ['', 'git push origin HEAD:main'],
    ['', 'git reset HEAD a'],
    ['', 'git switch -c x'],
    ['', 'git tag v1'],
    ['', 'echo a#b'],
    ['', 'git log --format=%H > out.txt'],
    ['', 'find . -name \'*.rs\' -exec grep x {} +'],
    ['', 'cat <<<\'git stash\''],
  ];
  const wrong = cases.flatMap(([expected, command]) => {
    const run = policy(box, ['command'], command);
    return run.status === 0 && decision(run.stdout) === expected ? [] : [`${command} => ${run.stdout}${run.stderr}`];
  });
  assert.deepEqual(wrong, []);
});

test('paths: a protected file is found however it is written; the rest of the repo is free', (t) => {
  const box = repo(t);
  const denied = ['.baseline.json', './docs/../.BASELINE.json', join(box.dir, '.claude/settings.json'), 'new/../.codex/rules/x', '.claude/hooks/new.sh', 'clippy.toml'];
  for (const path of denied) assert.equal(decision(policy(box, ['path', path]).stdout), 'deny', path);
  for (const path of ['src/lib.rs', 'docs/clippy.toml', '/etc/hosts', '../.baseline.json']) assert.equal(policy(box, ['path', path]).stdout, '', path);
  assert.equal(decision(policy(box, ['path', '../.baseline.json', join(box.dir, 'docs')]).stdout), 'deny');
  box.write('scripts/agent-policy.json', JSON.stringify({ commands: {}, paths: ['Makefile'] }));
  assert.equal(decision(policy(box, ['path', 'makefile']).stdout), 'deny');
});

test('it cannot decide without jq, with a broken policy or a patch that names no file', (t) => {
  const box = repo(t);
  assert.equal(policy(box, ['patch'], '*** Begin Patch\n*** End Patch').status, 3);
  box.write('scripts/agent-policy.json', '{');
  assert.equal(policy(box, ['command'], 'ls').status, 3);
  box.without('jq');
  assert.equal(policy(box, ['command'], 'ls').status, 3);
});

const claude = (box: Sandbox, command: string) =>
  box.run(join(box.dir, '.claude/hooks/policy.sh'), [], { input: JSON.stringify({ tool_input: { command } }), env: { CLAUDE_PROJECT_DIR: box.dir } });

test('claude: deny, ask and silence; it blocks when it cannot read', (t) => {
  const box = repo(t);
  const answer = (command: string): string =>
    (JSON.parse(claude(box, command).stdout) as { hookSpecificOutput: { permissionDecision: string } }).hookSpecificOutput.permissionDecision;
  assert.equal(answer('git -C a stash'), 'deny');
  assert.equal(answer('git -C a clean -f'), 'ask');
  assert.equal(claude(box, 'ls').stdout, '');
  assert.equal(box.run(join(box.dir, '.claude/hooks/policy.sh'), [], { input: 'x' }).status, 2);
  box.without('jq');
  assert.equal(claude(box, 'ls').status, 2);
});

function hookOf(box: Sandbox, file: string, event: string): string {
  const config = JSON.parse(readFileSync(join(box.dir, file), 'utf8')) as Record<string, Record<string, { hooks: { command: string }[] }[]>>;
  return (config['hooks'] ?? config['baseline-policy'])?.[event]?.[0]?.hooks[0]?.command ?? '';
}

const codex = (box: Sandbox, event: string, tool: string, command: unknown) =>
  box.run(join(box.bin, 'sh'), ['-c', hookOf(box, '.codex/hooks.json', event)], {
    input: JSON.stringify({ cwd: box.dir, tool_name: tool, tool_input: { command } }),
  });

const patch = (...lines: string[]): string => ['*** Begin Patch', ...lines, '*** End Patch'].join('\n');

test('codex: forbidden is blocked; what a prefix rule prompts for is left to it, the rest is blocked', (t) => {
  const box = repo(t);
  const status = (command: string | string[]): number | null => codex(box, 'PreToolUse', 'Bash', command).status;
  for (const command of [['bash', '-lc', 'git stash'], 'git push origin :x', 'git stash', 'git push origin main --force', 'git -C a clean -fd', 'git clean -fd > log', 'git clean -fd & ls', 'git clean -fd\nls']) {
    assert.equal(status(command), 2, String(command));
  }
  for (const command of ['ls', 'git clean -fd', 'ls && git reset --hard HEAD', 'git push origin main']) assert.equal(status(command), 0, command);
  assert.match(codex(box, 'PreToolUse', 'Bash', 'git push o m --force').stderr, /Ask them to run it/);
});

test('codex: a patch over a protected file is blocked, also as a move or through the shell', (t) => {
  const box = repo(t);
  const status = (tool: string, text: unknown): number | null => codex(box, 'PreToolUse', tool, text).status;
  assert.equal(status('apply_patch', patch('*** Update File: src/a.rs', '+x')), 0);
  assert.equal(status('apply_patch', patch('*** Update File: src/a.rs', '+x', '*** Update File: ./docs/../.baseline.json', '+x')), 2);
  assert.equal(status('apply_patch', patch('*** Update File: a', '*** Move to: .codex/hooks.json')), 2);
  assert.equal(status('apply_patch', patch('*** Update File: src/a.rs', '+x', '  *** Delete File: clippy.toml')), 2);
  assert.equal(status('Bash', ['apply_patch', patch('*** Add File: .claude/settings.json')]), 2);
  assert.equal(status('apply_patch', 'nothing'), 2);
  assert.equal(status('apply_patch', undefined), 2);
});

test('codex: findings of an edit come back with exit 2', (t) => {
  const box = repo(t);
  box.write('lib.rs', `${ALLOW}\n`);
  const run = codex(box, 'PostToolUse', 'apply_patch', patch('*** Update File: lib.rs', '+x'));
  assert.equal(run.status, 2);
  assert.match(run.stderr, /lib\.rs:1: suppression/);
  assert.equal(codex(box, 'PostToolUse', 'apply_patch', patch('*** Delete File: gone.rs')).status, 0);
});

function antigravity(box: Sandbox, event: string, name: string, args: object, workspace = box.dir): Record<string, string> {
  const run = box.run(join(box.bin, 'sh'), ['-c', hookOf(box, '.agents/hooks.json', event)], {
    input: JSON.stringify({ workspacePaths: [workspace], cwd: box.dir, toolCall: { name, args }, result: 'done' }),
  });
  assert.equal(run.status, 0);
  return JSON.parse(run.stdout) as Record<string, string>;
}

test('antigravity: it always exits 0 with a decision', (t) => {
  const box = repo(t);
  const pre = (name: string, args: object, workspace?: string): string | undefined => antigravity(box, 'PreToolUse', name, args, workspace)['decision'];
  assert.equal(pre('run_command', { CommandLine: 'ls; git stash' }), 'deny');
  assert.equal(pre('run_command', { CommandLine: 'git clean -fd' }), 'force_ask');
  assert.equal(pre('run_command', { CommandLine: 'ls' }), undefined);
  assert.equal(pre('write_file', { Path: join(box.dir, '.agents/hooks.json') }), 'deny');
  assert.equal(pre('edit_file', { Path: 'src/a.rs' }), undefined);
  assert.equal(pre('edit_file', {}), 'deny');
  assert.equal(pre('run_command', { CommandLine: 'ls' }, '/nowhere'), 'deny');
  box.without('jq');
  const answer = antigravity(box, 'PreToolUse', 'run_command', { CommandLine: 'ls' });
  assert.equal(answer['decision'], 'deny');
  assert.match(answer['reason'] ?? '', /jq/);
});

test('antigravity: findings are added to the result of the edit', (t) => {
  const box = repo(t);
  box.write('lib.rs', 'fn a() {}\n');
  assert.deepEqual(antigravity(box, 'PostToolUse', 'edit_file', { Path: 'lib.rs' }), {});
  box.write('lib.rs', `${ALLOW}\n`);
  assert.match(antigravity(box, 'PostToolUse', 'edit_file', { Path: 'lib.rs' })['overwriteResult'] ?? '', /^done\n[^]*lib\.rs:1: suppression/);
});

test('one agent: the others leave no file, and AGENTS.md has no personal rule', (t) => {
  const box = repo(t, 'rust,codex');
  for (const path of ['CLAUDE.md', '.claude', '.agents/hooks.json', 'docs/process/working-agreements.md']) assert.equal(existsSync(join(box.dir, path)), false, path);
  assert.doesNotMatch(readFileSync(join(box.dir, 'AGENTS.md'), 'utf8'), /Spanish|Co-Authored|\{\{|@AGENTS/);
  assert.match(readFileSync(join(repo(t, 'rust,owner').dir, 'AGENTS.md'), 'utf8'), /Spanish/);
});

test('every module together: AGENTS.md fits what every agent reads', (t) => {
  const run = new Repo(t, 'node-ts,rust,github,knope,frontend,owner').stubSkills().check();
  assert.equal(run.code, 0, run.output);
  assert.ok(run.lines('PASS').some((line) => line.startsWith('PASS core.agents-md.max-bytes')));
});
