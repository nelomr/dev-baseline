// Builds throwaway target repos with the real `init` CLI and runs the real `check` CLI on them, so no
// copy of a baseline file is kept here.

import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import type { TestContext } from 'node:test';

const root = resolve(import.meta.dirname, '..');

export interface CheckRun {
  code: number | null;
  output: string;
  lines: (status: string) => string[];
}

export class Repo {
  readonly dir: string;

  constructor(t: TestContext, profiles: string) {
    // Real path: git resolves symlinks (macOS /var), and the hook compares paths with git's root.
    this.dir = realpathSync(mkdtempSync(join(tmpdir(), 'baseline-fixture-')));
    t.after(() => rmSync(this.dir, { recursive: true, force: true }));
    const args = ['tools/init.ts', this.dir, '--name', 'fixture', '--profiles', profiles];
    const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`init failed: ${run.stderr}`);
  }

  write(path: string, content: string): void {
    writeFileSync(join(this.dir, path), content);
  }

  replace(path: string, from: string, to: string): void {
    const content = readFileSync(join(this.dir, path), 'utf8');
    if (!content.includes(from)) throw new Error(`${path} does not contain: ${from}`);
    this.write(path, content.replace(from, to));
  }

  remove(path: string): void {
    rmSync(join(this.dir, path));
  }

  waive(waiver: Record<string, string>): void {
    const baseline = JSON.parse(readFileSync(join(this.dir, '.baseline.json'), 'utf8')) as object;
    this.write('.baseline.json', JSON.stringify({ ...baseline, waivers: [waiver] }));
  }

  check(): CheckRun {
    const run = spawnSync(process.execPath, ['tools/check.ts', this.dir], { cwd: root, encoding: 'utf8' });
    const all = run.stdout.split('\n');
    const lines = (status: string): string[] => all.filter((line) => line.startsWith(`${status} `));
    return { code: run.status, output: run.stdout + run.stderr, lines };
  }
}

export function idsOf(lines: readonly string[]): string[] {
  return lines.map((line) => (line.split(' ')[1] ?? '').replace(/:$/, ''));
}
