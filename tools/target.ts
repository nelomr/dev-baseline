// What `init` and `upgrade` share: the published presets and writing into a target repository.

import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, lstatSync, mkdirSync, readFileSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import type { Manifest } from './lib/manifest.ts';
import { folderSource, repoSource } from './lib/presets.ts';

const root = resolve(import.meta.dirname, '..');

export const LOCK = '.baseline.lock.json';
export const readSource = (path: string): string => readFileSync(join(root, path), 'utf8');
export const readManifest = (): Manifest => JSON.parse(readSource('baseline.json')) as Manifest;
export const hash = (content: string): string => createHash('sha256').update(content).digest('hex');

// Consumers download the presets from GitHub, so only a published commit can be linked. A folder is for tests and
// work offline.
export function presetsSource(manifest: Manifest, folder: string | undefined): string {
  if (folder !== undefined) return folderSource(resolve(folder));
  const paths = ['--', 'presets', 'schemas'];
  const unpublished = git(['status', '--porcelain', ...paths]) + git(['diff', '--name-only', 'origin/main', ...paths]);
  if (unpublished !== '') {
    console.error('Refusing to link the OpenSpec presets: presets/ or schemas/ differ from origin/main.');
    console.error('Push them (or git pull) first, or link a local folder with --presets <dir>.');
    process.exit(1);
  }
  return repoSource(manifest.openspec.presets, git(['log', '-1', '--format=%H', 'origin/main', ...paths]).trim());
}

function git(args: string[]): string {
  const run = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
  if (run.status === 0) return run.stdout;
  console.error(`Cannot find the published OpenSpec presets: git ${args[0]} failed. ${run.stderr ?? ''}`.trim());
  console.error('Run this from a git clone of dev-baseline, or link a local folder with --presets <dir>.');
  process.exit(1);
}

// Whether writing there could change a file elsewhere (a symbolic link on the way) or cannot be done (a folder in its
// place, or a file in the place of one of its folders).
export function isBlocked(target: string, path: string): boolean {
  const parts = path.split('/');
  for (let i = 1; i <= parts.length; i++) {
    const stat = lstatSync(join(target, ...parts.slice(0, i)), { throwIfNoEntry: false });
    if (stat === undefined) return false;
    if (i < parts.length ? !stat.isDirectory() : !stat.isFile()) return true;
  }
  return false;
}

export function pathExists(path: string): boolean {
  return lstatSync(path, { throwIfNoEntry: false }) !== undefined;
}

export function writeTo(target: string, dest: string, content: string, manifest: Manifest): void {
  const path = join(target, dest);
  mkdirSync(dirname(path), { recursive: true });
  const mode = sourceModeOf(dest, manifest);
  writeFileSync(path, content, { mode });
  // The mode above is only for a new file.
  if ((mode & 0o100) !== 0) chmodSync(path, mode);
}

export function linkIn(target: string, link: { path: string; target: string }): void {
  const path = join(target, link.path);
  mkdirSync(dirname(path), { recursive: true });
  symlinkSync(link.target, path);
}

function sourceModeOf(dest: string, manifest: Manifest): number {
  const entry = Object.values(manifest.modules).flatMap((m) => m.files).find((f) => f.dest === dest);
  return entry?.mode === 'copy' ? statSync(join(root, entry.src)).mode & 0o777 : 0o644;
}
