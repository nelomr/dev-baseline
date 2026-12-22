// A round of evals: which runs, in which order, and when to stop spending.

export type Arm = 'with' | 'without';

export interface Run {
  name: string;
  arm: Arm;
  repetition: number;
}

export interface RunResult extends Run {
  verdict: 'pass' | 'fail' | 'invalid';
  problems: string[];
  cost: number;
}

export interface Limits {
  // Dollars for one run and for the whole round.
  budget: number;
  total: number;
}

// Repetition by repetition, so a round that stops early still compares the same cases.
export function planRuns(names: readonly string[], arms: readonly Arm[], repetitions: number): Run[] {
  return Array.from({ length: repetitions }, (_, i) => i + 1).flatMap((repetition) =>
    names.flatMap((name) => arms.map((arm) => ({ name, arm, repetition }))),
  );
}

// A run starts only when its whole budget fits in what is left.
export function playRound(runs: readonly Run[], { budget, total }: Limits, play: (run: Run) => RunResult): { results: RunResult[]; missing: Run[] } {
  const results: RunResult[] = [];
  let spent = 0;
  for (const [index, run] of runs.entries()) {
    if (cents(spent + budget) > cents(total)) return { results, missing: runs.slice(index) };
    const result = play(run);
    results.push(result);
    spent += result.cost;
  }
  return { results, missing: [] };
}

function cents(dollars: number): number {
  return Math.round(dollars * 100);
}

export function renderRound(results: readonly RunResult[], missing: readonly Run[]): string {
  const names = [...new Set([...results, ...missing].map((r) => r.name))];
  const arms = [...new Set([...results, ...missing].map((r) => r.arm))];
  const row = (cells: readonly string[]): string => `| ${cells.join(' | ')} |`;
  const cell = (name: string, arm: Arm): string => {
    const valid = results.filter((r) => r.name === name && r.arm === arm && r.verdict !== 'invalid');
    return `${valid.filter((r) => r.verdict === 'pass').length} of ${valid.length}`;
  };
  const failed = results.filter((r) => r.verdict !== 'pass');
  return [
    [row(['Case', ...arms.map((arm) => `${arm} the baseline`)]), row(['---', ...arms.map(() => '---')]), ...names.map((n) => row([n, ...arms.map((a) => cell(n, a))]))].join('\n'),
    ...(arms.length === 2 ? names.flatMap((name) => (sameResult(results, name) ? [`${name}: the baseline shows no effect.`] : [])) : []),
    ...(failed.length === 0 ? [] : [failed.map((r) => `- ${labelOf(r)}: ${r.verdict}: ${r.problems.join('; ')}`).join('\n')]),
    ...(missing.length === 0 ? [] : [`Not run, the round reached its total: ${missing.map(labelOf).join(', ')}`]),
    `Reported cost: $${results.reduce((sum, r) => sum + r.cost, 0).toFixed(2)}`,
  ].join('\n\n') + '\n';
}

export function labelOf({ name, arm, repetition }: Run): string {
  return `${name}-${arm}-${repetition}`;
}

// The same share of passes, with at least one valid run on each side.
function sameResult(results: readonly RunResult[], name: string): boolean {
  const [a, b] = (['with', 'without'] as const).map((arm) => {
    const valid = results.filter((r) => r.name === name && r.arm === arm && r.verdict !== 'invalid');
    return { passed: valid.filter((r) => r.verdict === 'pass').length, valid: valid.length };
  });
  return a !== undefined && b !== undefined && a.valid > 0 && b.valid > 0 && a.passed * b.valid === b.passed * a.valid;
}
