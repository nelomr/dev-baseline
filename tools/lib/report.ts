// The audit report: failures by severity with their fix, then what is waived, skipped and really enforced.

import type { Check, Enforcement, Severity } from './manifest.ts';
import type { Outcome } from './waivers.ts';

export interface ReportInput {
  version: string;
  modules: readonly string[];
  outcomes: readonly Outcome[];
  checks: readonly Check[];
  enforcement: readonly Enforcement[];
}

const SEVERITIES: readonly Severity[] = ['critical', 'required', 'recommended'];

export function renderReport({ version, modules, outcomes, checks, enforcement }: ReportInput): string {
  const byId = new Map(checks.map((check) => [check.id, check]));
  const of = (status: Outcome['status']): Outcome[] => outcomes.filter((o) => o.status === status);
  // A failure without a check is a bad waiver: the exceptions themselves are broken.
  const severityOf = (o: Outcome): Severity => {
    const check = byId.get(o.id);
    return check === undefined ? 'critical' : (check.severity ?? 'required');
  };
  const failures = SEVERITIES.flatMap((severity) => {
    const list = of('FAIL').filter((o) => severityOf(o) === severity);
    return list.length === 0 ? [] : [`## ${title(severity)} (${list.length})`, list.map((o) => failure(o, byId.get(o.id))).join('\n')];
  });
  const plain = (heading: string, list: Outcome[]): string[] =>
    list.length === 0 ? [] : [`## ${heading} (${list.length})`, list.map((o) => `- \`${o.id}\`: ${o.detail}`).join('\n')];
  return [
    '# Baseline report',
    `Baseline ${version}. Modules: ${modules.join(', ')}.\n` +
      `${of('PASS').length} passed, ${of('FAIL').length} failed, ${of('WAIVED').length} waived, ${of('SKIP').length} skipped.`,
    ...failures,
    ...plain('Waived', of('WAIVED')),
    ...plain('Skipped', of('SKIP')),
    ...enforcementTable(enforcement, modules),
  ].join('\n\n') + '\n';
}

function failure({ id, detail }: Outcome, check: Check | undefined): string {
  if (check === undefined) return `- \`${id}\`: ${detail}\n  - Fix: the human corrects or removes the waiver in \`.baseline.json\`.`;
  return `- \`${id}\`: ${detail}\n  - Why: ${check.why}\n  - Fix: ${check.fix ?? fixOf(check)}`;
}

function fixOf(check: Check): string {
  switch (check.kind) {
    case 'file-equals':
      return `copy \`${check.src}\` from the baseline; if the repository has its own version, show the diff first.`;
    case 'block':
      return `copy the \`${check.block}\` block of \`${check.src}\`; project text goes outside the markers.`;
    case 'task':
      return `the human declares the command of the \`${check.name}\` task in \`.baseline.json\`.`;
    case 'risk':
      return check.rule === 'map' ? 'the human corrects `risk` in `.baseline.json`: agents propose the entry.' : 'the human declares a `mutate` command with `{area}` in `.baseline.json`.';
    case 'limit':
      return 'tighten the value; a stricter one passes too.';
    case 'max-lines':
    case 'max-bytes':
      return 'move detail to a document read on demand and leave a one-line pointer.';
    case 'json-includes':
    case 'text-includes':
      return `add what is missing to \`${check.path}\`; keep what is there.`;
    case 'absent':
      return `ask the human before removing \`${check.path}\`.`;
    case 'openspec-drift':
    case 'file-exists':
      return `create \`${check.path}\` from the baseline's version.`;
  }
}

function enforcementTable(enforcement: readonly Enforcement[], modules: readonly string[]): string[] {
  const agents = Object.keys(enforcement[0]?.levels ?? {}).filter((agent) => modules.includes(agent));
  if (agents.length === 0) return [];
  const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  const lines = enforcement.map((e) => row([e.policy, ...agents.map((a) => e.levels[a] ?? 'advisory'), e.backstop]));
  return ['## What each agent enforces', [row(['Policy', ...agents, 'Backstop']), row(['Policy', ...agents, 'Backstop'].map(() => '---')), ...lines].join('\n')];
}

function title(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
