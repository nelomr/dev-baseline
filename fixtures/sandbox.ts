// A PATH with the tools the guards may use and nothing else: no node, npm or pnpm. gitleaks and cargo are
// stubs, so the tests need neither: the text LEAK-MARK is a leak, and CARGO_* variables set cargo's answers.

import { spawnSync } from 'node:child_process';
import type { SpawnSyncReturns } from 'node:child_process';
import { chmodSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join } from 'node:path';
import type { TestContext } from 'node:test';

const TOOLS = ['sh', 'env', 'git', 'jq', 'awk', 'grep', 'sed', 'tr', 'find', 'sort', 'cat', 'dirname', 'mkdir'];

const GITLEAKS = `#!/bin/sh
case "$1 $2 $3" in
  version*) exit 0 ;;
  "git --pre-commit --staged") text=$(git diff --cached) ;;
  "git --pre-commit "*) text=$(git diff) ;;
  "git --log-opts="*) text=$(git log -p \${2#--log-opts=}) ;;
  dir*) text=$(cat "$2") ;;
  *) echo "gitleaks stub: unexpected $*" >&2; exit 3 ;;
esac
case "$text" in *LEAK-MARK*) echo "leaks found" >&2; exit 1 ;; esac
`;

const CARGO = `#!/bin/sh
case "$1" in
  metadata) printf '%s' "$CARGO_METADATA" ;;
  fmt) [ -z "$CARGO_FMT" ] || { echo "$CARGO_FMT"; exit 1; } ;;
  clippy) [ -z "$CARGO_CLIPPY" ] || { echo "$CARGO_CLIPPY"; exit 1; } ;;
esac
`;

export const ONE_MEMBER = '{"packages":[],"workspace_members":["a"]}';

export class Sandbox {
  readonly dir: string;
  readonly bin: string;

  constructor(t: TestContext, dir?: string) {
    this.dir = dir ?? temp(t, 'baseline-guard-');
    this.bin = temp(t, 'baseline-bin-');
    for (const tool of TOOLS) symlinkSync(which(tool), join(this.bin, tool));
    this.tool('gitleaks', GITLEAKS);
    this.tool('cargo', CARGO);
  }

  tool(name: string, script: string): void {
    writeFileSync(join(this.bin, name), script);
    chmodSync(join(this.bin, name), 0o755);
  }

  without(name: string): void {
    rmSync(join(this.bin, name));
  }

  write(path: string, content: string): void {
    mkdirSync(dirname(join(this.dir, path)), { recursive: true });
    writeFileSync(join(this.dir, path), content);
  }

  run(command: string, args: string[] = [], options: { env?: Record<string, string>; input?: string } = {}): SpawnSyncReturns<string> {
    return spawnSync(command, args, {
      cwd: this.dir,
      encoding: 'utf8',
      input: options.input ?? '',
      env: { PATH: this.bin, HOME: this.dir, GIT_CONFIG_NOSYSTEM: '1', CARGO_METADATA: ONE_MEMBER, ...options.env },
    });
  }

  git(...args: string[]): SpawnSyncReturns<string> {
    const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.com', '-c', 'commit.gpgsign=false'];
    return this.run(join(this.bin, 'git'), [...identity, ...args]);
  }
}

function temp(t: TestContext, prefix: string): string {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), prefix)));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  return dir;
}

function which(tool: string): string {
  const found = (process.env['PATH'] ?? '').split(delimiter).map((dir) => join(dir, tool)).find((path) => existsSync(path));
  if (found === undefined) throw new Error(`the guard tests need ${tool}`);
  return found;
}
