// Pure planning of an upgrade: what to do with each file the baseline would write today, given what the target has
// and the hashes of what the baseline wrote last time. Without hashes it is a first adoption.

import { blockIds, blockOf, replaceBlock } from './blocks.ts';
import type { Ownership } from './manifest.ts';
import { unionOf } from './union.ts';

export type Kind =
  // Written.
  | 'create'
  | 'update'
  // Left as it is: the baseline's version goes to the patch.
  | 'propose'
  // Left as it is: changed by the project, but not by the baseline since.
  | 'keep'
  | 'deleted'
  | 'manual'
  | 'same';

export interface Action {
  path: string;
  kind: Kind;
  content: string;
}

export interface UpgradeInput {
  writes: readonly { dest: string; content: string; own: Ownership }[];
  // `path`, or `path#block`, to the hash of what the baseline wrote.
  lock: Readonly<Record<string, string>>;
  read: (path: string) => string | undefined;
  // It cannot be read or written safely: a symbolic link, a folder in its place, not text.
  isManual: (path: string) => boolean;
  hash: (content: string) => string;
}

export interface UpgradePlan {
  actions: Action[];
  // In the lock, but no longer part of the baseline.
  orphans: string[];
  lock: Record<string, string>;
}

type Step = { kind: Kind; content: string };

export function planUpgrade(input: UpgradeInput): UpgradePlan {
  const { writes, lock, read, isManual } = input;
  const actions = writes.map(({ dest, content, own }): Action => {
    const current = read(dest);
    if (isManual(dest)) return { path: dest, kind: current === content ? 'same' : 'manual', content };
    if (current === undefined) return { path: dest, kind: Object.hasOwn(lock, dest) ? 'deleted' : 'create', content };
    return { path: dest, ...stepFor(own, dest, current, content, input) };
  });
  const known = new Set(writes.map((w) => w.dest));
  return {
    actions,
    orphans: Object.keys(lock).filter((key) => !key.includes('#') && !known.has(key) && read(key) !== undefined),
    lock: lockOf(input),
  };
}

export function lockOf({ writes, hash }: Pick<UpgradeInput, 'writes' | 'hash'>): Record<string, string> {
  return Object.fromEntries(
    writes.flatMap(({ dest, content, own }) => [
      [dest, hash(content)],
      ...(own === 'blocks' ? blockIds(content).map((id) => [`${dest}#${id}`, hash(blockOf(content, id) ?? '')]) : []),
    ]),
  );
}

function stepFor(own: Ownership, path: string, current: string, next: string, input: UpgradeInput): Step {
  if (current === next) return { kind: 'same', content: next };
  if (own === 'seed') return { kind: 'keep', content: current };
  if (own === 'blocks') return blocksStep(path, current, next, input);
  const kind = kindOf(path, current, next, input);
  if (own === 'union' && kind !== 'update') return unionStep(current, next);
  return { kind, content: next };
}

// The current text is the baseline's (`update`), the project's over a baseline that did not change (`keep`), or both
// changed (`propose`).
function kindOf(key: string, current: string, next: string, { lock, hash }: UpgradeInput): 'update' | 'keep' | 'propose' {
  if (lock[key] === hash(current)) return 'update';
  return lock[key] === hash(next) ? 'keep' : 'propose';
}

function unionStep(current: string, next: string): Step {
  const merged = unionOf(current, next);
  if (merged === undefined) return { kind: 'propose', content: next };
  return { kind: merged === current ? 'keep' : 'update', content: merged };
}

function blocksStep(path: string, current: string, next: string, input: UpgradeInput): Step {
  let updated = current;
  let proposed = current;
  for (const id of blockIds(next)) {
    const theirs = blockOf(next, id) ?? '';
    const ours = blockOf(current, id);
    if (ours === theirs) continue;
    const kind = ours === undefined ? 'propose' : kindOf(`${path}#${id}`, ours, theirs, input);
    if (kind === 'update') updated = replaceBlock(updated, id, theirs);
    if (kind !== 'keep') proposed = replaceBlock(proposed, id, theirs);
  }
  // A document with a block to propose is proposed whole: half an update would make its patch fail.
  if (proposed !== updated) return { kind: 'propose', content: proposed };
  return { kind: updated === current ? 'keep' : 'update', content: updated };
}
