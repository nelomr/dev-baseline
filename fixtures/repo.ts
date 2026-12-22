// Builds throwaway target repos with the real `init` CLI and runs the real `check` CLI on them, so no
// copy of a baseline file is kept here.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import type { TestContext } from 'node:test';
import type { Manifest } from '../tools/lib/manifest.ts';
import { SKILLS } from '../tools/lib/openspec-cli.ts';
import { runOpenspec } from '../tools/run-openspec.ts';

const root = resolve(import.meta.dirname, '..');

export interface CheckRun {
  code: number | null;
  output: string;
  lines: (status: string) => string[];
}

export class Repo {
  readonly dir: string;

  constructor(t: TestContext, modules: string) {
    // Real path: git resolves symlinks (macOS /var), and the hook compares paths with git's root.
    this.dir = realpathSync(mkdtempSync(join(tmpdir(), 'baseline-fixture-')));
    t.after(() => rmSync(this.dir, { recursive: true, force: true }));
    const args = ['tools/init.ts', this.dir, '--name', 'fixture', '--modules', modules, '--presets', root];
    const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`init failed: ${run.stderr}`);
  }

  write(path: string, content: string): void {
    mkdirSync(dirname(join(this.dir, path)), { recursive: true });
    writeFileSync(join(this.dir, path), content);
  }

  // Placeholders for the skills OpenSpec installs; `skills()` installs the real ones, over the network.
  stubSkills(): this {
    for (const skill of SKILLS) this.write(`.agents/skills/${skill}/SKILL.md`, 'stub\n');
    this.write('.claude/skills/openspec/SKILL.md', 'stub\n');
    return this;
  }

  skills(agents: string): void {
    const args = ['tools/skills.ts', this.dir, '--agents', agents];
    const run = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8' });
    if (run.status !== 0) throw new Error(`skills failed: ${run.stdout}${run.stderr}`);
  }

  replace(path: string, from: string, to: string): void {
    const content = readFileSync(join(this.dir, path), 'utf8');
    if (!content.includes(from)) throw new Error(`${path} does not contain: ${from}`);
    this.write(path, content.replace(from, to));
  }

  remove(path: string): void {
    rmSync(join(this.dir, path));
  }

  setBaseline(changes: object): void {
    const baseline = JSON.parse(readFileSync(join(this.dir, '.baseline.json'), 'utf8')) as object;
    this.write('.baseline.json', JSON.stringify({ ...baseline, ...changes }));
  }

  waive(waiver: Record<string, string>): void {
    this.setBaseline({ waivers: [waiver] });
  }

  // Runs inside the repo, so not for one whose package.json requires pnpm.
  openspec(...args: string[]): string {
    const manifest = JSON.parse(readFileSync(join(root, 'baseline.json'), 'utf8')) as Manifest;
    const run = runOpenspec(manifest.openspec.version, args, { cwd: this.dir });
    if (run.code !== 0) throw new Error(`openspec ${args[0]} failed: ${run.stdout}${run.stderr}`);
    return run.stdout;
  }

  check(...flags: string[]): CheckRun {
    return checkDir(this.dir, ...flags);
  }
}

export function checkDir(dir: string, ...flags: string[]): CheckRun {
  const run = spawnSync(process.execPath, ['tools/check.ts', dir, ...flags], { cwd: root, encoding: 'utf8' });
  const all = run.stdout.split('\n');
  const lines = (status: string): string[] => all.filter((line) => line.startsWith(`${status} `));
  return { code: run.status, output: run.stdout + run.stderr, lines };
}

export function idsOf(lines: readonly string[]): string[] {
  return lines.map((line) => (line.split(' ')[1] ?? '').replace(/:$/, ''));
}
