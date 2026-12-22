// Evaluates manifest checks against a target repo and its baseline sources.

import { blockOf } from './blocks.ts';
import type { BlockCheck, Check, LimitCheck } from './manifest.ts';
import { commandsOf, readContract } from './contract.ts';
import type { Contract } from './contract.ts';
import { driftOf } from './openspec-drift.ts';
import { areasOf, problemsOf } from './risk.ts';
import type { Matches } from './risk.ts';

export interface CheckResult {
  id: string;
  ok: boolean;
  detail: string;
  skipped?: true;
}

type Read = (path: string) => string | undefined;
type ReadSource = (path: string) => string;
type DryRun = () => string;
type Verdict = { ok: boolean; detail: string };

const pass: Verdict = { ok: true, detail: '' };
const fail = (detail: string): Verdict => ({ ok: false, detail });

export interface RunOptions {
  // Runs the pinned OpenSpec CLI; without it, checks that need it are skipped.
  dryRun?: DryRun;
  // The baseline's own tasks and slots, which the target's `.baseline.json` may replace.
  contract?: Contract;
  // Whether a glob matches a file of the target; by default every path of the risk map does.
  matches?: Matches;
}

export function runChecks(
  checks: readonly Check[],
  read: Read,
  readSource: ReadSource,
  { dryRun, contract = { tasks: {}, slots: {} }, matches = () => true }: RunOptions = {},
): CheckResult[] {
  const own = readContract(read('.baseline.json'));
  return checks.map((entry) => {
    const check = { ...entry, path: pathOf(entry.path, own, contract) };
    const skip = skipReason(check, read, own, contract);
    if (skip !== undefined) return { id: check.id, ok: true, detail: skip, skipped: true };
    if (check.kind === 'openspec-drift') return { id: check.id, ...drift(check.path, read, dryRun) };
    if (check.kind === 'risk') return { id: check.id, ...riskOf(check.rule, own, matches) };
    if (check.kind === 'task') return { id: check.id, ...task(check.name, own) };
    return { id: check.id, ...evaluate(check, read, readSource) };
  });
}

function pathOf(path: string, own: Contract, contract: Contract): string {
  if (!path.startsWith('slot:')) return path;
  const slot = path.slice('slot:'.length);
  return own.slots[slot] ?? contract.slots[slot] ?? path;
}

function skipReason(check: Check, read: Read, own: Contract, contract: Contract): string | undefined {
  const probe = check.applies?.exists;
  if (probe !== undefined && read(probe) === undefined) return `not applicable: no ${probe}`;
  const tier = check.applies?.tier;
  if (tier !== undefined && areasOf(own.risk, tier).length === 0) return `not applicable: no ${tier} area in the risk map`;
  if (check.unlessTask === undefined) return undefined;
  const declared = commandsOf(own.tasks[check.unlessTask]).join(' && ');
  const isOwn = declared !== '' && declared !== commandsOf(contract.tasks[check.unlessTask]).join(' && ');
  return isOwn ? `the project runs its own ${check.unlessTask}: ${declared}` : undefined;
}

function task(name: string, own: Contract): Verdict {
  return commandsOf(own.tasks[name]).length > 0 ? pass : fail(`.baseline.json declares no task "${name}"`);
}

function riskOf(rule: 'map' | 'mutate', own: Contract, matches: Matches): Verdict {
  if (rule === 'map') {
    const problems = problemsOf(own.risk, matches);
    return problems.length === 0 ? pass : fail(problems.join('; '));
  }
  const commands = commandsOf(own.tasks['mutate']);
  if (commands.length === 0) return fail('.baseline.json declares no task "mutate"');
  return commands.every((command) => command.includes('{area}')) ? pass : fail('the task "mutate" does not take an {area}');
}

function drift(path: string, read: Read, dryRun?: DryRun): Omit<CheckResult, 'id'> {
  if (read(path) === undefined) return fail(`${path} is missing`);
  if (dryRun === undefined) return { ok: true, detail: 'runs OpenSpec: needs --run', skipped: true };
  return driftOf(dryRun());
}

function evaluate(check: Exclude<Check, { kind: 'openspec-drift' | 'task' | 'risk' }>, read: Read, readSource: ReadSource): Verdict {
  const content = read(check.path);
  if (check.kind === 'absent') return content === undefined ? pass : fail(`${check.path} exists`);
  if (content === undefined) return fail(`${check.path} is missing`);
  switch (check.kind) {
    case 'file-exists':
      return pass;
    case 'file-equals':
      return content === readSource(check.src) ? pass : fail(`${check.path} differs from baseline ${check.src}`);
    case 'json-includes':
      return jsonIncludes(content, check.path, check.pointer, check.values);
    case 'text-includes':
      return missingValues(check.values, (v) => content.includes(v), check.path);
    case 'block':
      return block(content, check, readSource);
    case 'max-bytes': {
      const bytes = new TextEncoder().encode(content).length;
      return bytes <= check.max ? pass : fail(`${check.path} has ${bytes} bytes, max ${check.max}`);
    }
    case 'max-lines':
      return maxLines(content, check.path, check.max);
    case 'limit':
      return limit(content, check);
  }
}

function missingValues(values: readonly string[], has: (v: string) => boolean, path: string): Verdict {
  const missing = values.filter((value) => !has(value));
  return missing.length === 0 ? pass : fail(`${path} lacks: ${missing.join(', ')}`);
}

function block(content: string, check: BlockCheck, readSource: ReadSource): Verdict {
  const expected = blockOf(readSource(check.src), check.block);
  if (expected === undefined) throw new Error(`${check.src} has no block ${check.block}`);
  const actual = blockOf(content, check.block);
  if (actual === undefined) return fail(`${check.path} has no baseline block "${check.block}"`);
  return expected.includes('{{') || actual === expected ? pass : fail(`${check.path} changes the baseline block "${check.block}"`);
}

function maxLines(content: string, path: string, max: number): Verdict {
  const lines = content.split('\n');
  const count = content.endsWith('\n') ? lines.length - 1 : lines.length;
  return count <= max ? pass : fail(`${path} has ${count} lines, max ${max}`);
}

function limit(content: string, check: LimitCheck): Verdict {
  const raw = new RegExp(check.extract, 'm').exec(content)?.[1];
  const value = Number(raw);
  if (!raw || Number.isNaN(value)) {
    return fail(`${check.path} has no number for ${check.extract}`);
  }
  if ('max' in check) return value <= check.max ? pass : fail(`${check.path} has ${value}, max ${check.max}`);
  return value >= check.min ? pass : fail(`${check.path} has ${value}, min ${check.min}`);
}

function jsonIncludes(content: string, path: string, pointer: string, values: readonly string[]): Verdict {
  const parsed = parseJson(content);
  if (!parsed.ok) return fail(`${path} is not valid JSON`);
  const target = followPointer(parsed.value, pointer);
  if (!Array.isArray(target)) return fail(`${path} has no array at ${pointer}`);
  return missingValues(values, (v) => target.includes(v), `${path} ${pointer}`);
}

function parseJson(content: string): { ok: true; value: unknown } | { ok: false } {
  try {
    return { ok: true, value: JSON.parse(content) };
  } catch {
    return { ok: false };
  }
}

function followPointer(root: unknown, pointer: string): unknown {
  const keys = pointer.split('/').slice(1).map((k) => k.replaceAll('~1', '/').replaceAll('~0', '~'));
  let current = root;
  for (const key of keys) {
    if (current === null || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}
