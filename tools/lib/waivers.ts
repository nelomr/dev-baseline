// Waivers: recorded, human-approved, time-limited exceptions to a check (`.baseline.json` `waivers`).
// The current date is an input, so the verdict is a pure function of the files and the day.

import type { CheckResult } from './run-checks.ts';

export interface Outcome {
  id: string;
  status: 'PASS' | 'FAIL' | 'SKIP' | 'WAIVED';
  detail: string;
}

export interface WaiverInput {
  results: readonly CheckResult[];
  waivers: unknown;
  knownIds: readonly string[];
  today: string;
}

const MAX_MONTHS = 6;
const FIELDS = ['policy', 'reason', 'owner', 'date', 'review_by'] as const;

type Waiver = Record<(typeof FIELDS)[number], string>;

export function applyWaivers({ results, waivers, knownIds, today }: WaiverInput): Outcome[] {
  if (waivers !== undefined && !Array.isArray(waivers)) {
    return [...results.map((r) => outcomeOf(r)), failure('waivers', '`waivers` is not an array')];
  }
  const reasons = new Map<string, string>();
  const problems: Outcome[] = [];
  for (const [index, entry] of ((waivers ?? []) as unknown[]).entries()) {
    const problem = problemOf(entry, knownIds, today);
    if (problem === undefined) reasons.set((entry as Waiver).policy, (entry as Waiver).reason);
    else problems.push(failure(`waiver:${nameOf(entry, index)}`, problem));
  }
  return [...results.map((r) => outcomeOf(r, reasons.get(r.id))), ...problems];
}

function outcomeOf(result: CheckResult, reason?: string): Outcome {
  const { id, detail } = result;
  if (result.skipped) return { id, status: 'SKIP', detail };
  if (result.ok) return { id, status: 'PASS', detail };
  return reason === undefined ? failure(id, detail) : { id, status: 'WAIVED', detail: reason };
}

function failure(id: string, detail: string): Outcome {
  return { id, status: 'FAIL', detail };
}

function nameOf(entry: unknown, index: number): string {
  const policy = (entry as Partial<Waiver> | null)?.policy;
  return isText(policy) ? policy : `#${index + 1}`;
}

function problemOf(entry: unknown, knownIds: readonly string[], today: string): string | undefined {
  const waiver = (entry ?? {}) as Partial<Waiver>;
  const missing = FIELDS.filter((field) => !isText(waiver[field]));
  if (missing.length > 0) return `missing: ${missing.join(', ')}`;
  const { policy, owner, date, review_by: reviewBy } = waiver as Waiver;
  if (!knownIds.includes(policy)) return 'unknown policy';
  if (owner !== 'human') return `owner is ${owner}, only the human approves waivers`;
  if (!isDate(date) || !isDate(reviewBy)) return '`date` and `review_by` must be real YYYY-MM-DD dates';
  if (date > today) return `date ${date} is in the future`;
  if (reviewBy < today) return `expired on ${reviewBy}`;
  if (reviewBy > addMonths(date, MAX_MONTHS)) return `review_by is more than ${MAX_MONTHS} months after date`;
  return undefined;
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}

function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const parsed = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && isoOf(parsed) === text;
}

// Clamped to the last day of the month: 31 August plus six months is 28 (or 29) February.
function addMonths(text: string, months: number): string {
  const [year = 0, month = 1, day = 1] = text.split('-').map(Number);
  const lastDay = new Date(Date.UTC(year, month + months, 0)).getUTCDate();
  return isoOf(new Date(Date.UTC(year, month - 1 + months, Math.min(day, lastDay))));
}

function isoOf(date: Date): string {
  return date.toISOString().slice(0, 10);
}
