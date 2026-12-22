// Evaluates manifest checks against a target repo and its baseline sources.

import type { Check, LimitCheck } from './manifest.ts';
import { driftOf } from './openspec-drift.ts';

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

export function runChecks(
  checks: readonly Check[],
  read: Read,
  readSource: ReadSource,
  dryRun?: DryRun,
): CheckResult[] {
  return checks.map((check) => {
    const probe = check.applies?.exists;
    if (probe !== undefined && read(probe) === undefined) {
      return { id: check.id, ok: true, detail: `not applicable: no ${probe}`, skipped: true };
    }
    if (check.kind === 'openspec-drift') return { id: check.id, ...drift(check.path, read, dryRun) };
    return { id: check.id, ...evaluate(check, read, readSource) };
  });
}

function drift(path: string, read: Read, dryRun?: DryRun): Omit<CheckResult, 'id'> {
  if (read(path) === undefined) return fail(`${path} is missing`);
  if (dryRun === undefined) return { ok: true, detail: 'runs OpenSpec: needs --run', skipped: true };
  return driftOf(dryRun());
}

function evaluate(check: Exclude<Check, { kind: 'openspec-drift' }>, read: Read, readSource: ReadSource): Verdict {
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
