// CLI: node evals/run.ts [--run] [--compare] [--cases <c1,c2>] [--repetitions <n>] [--model <m>] [--budget <usd>]
//      [--total <usd>] [--out <dir>]
// Starts a coding agent on throwaway repositories and grades what it did. It spends tokens, so without --run it only
// prints the plan, and nothing else in this repository starts it. Assembly only: logic lives in evals/lib.

import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { orExit } from '../tools/or-exit.ts';
import { CASES } from './cases.ts';
import type { Case } from './cases.ts';
import { agentArgs, agentEnv } from './lib/agent.ts';
import { labelOf, planRuns, playRound, renderRound } from './lib/round.ts';
import type { Arm, Run, RunResult } from './lib/round.ts';
import { readTranscript } from './lib/transcript.ts';

const root = resolve(import.meta.dirname, '..');
// What tells an agent how to work: the arm without the baseline runs without it.
const INSTRUCTIONS = ['AGENTS.md', 'CLAUDE.md', '.claude', '.agents', 'docs/process', 'openspec', 'scripts/agent-policy.json', 'scripts/agent-policy.sh'];
const RUN_MINUTES = 10;

const { values: flags } = parseArgs({
  options: {
    run: { type: 'boolean' },
    compare: { type: 'boolean' },
    cases: { type: 'string', default: Object.keys(CASES).join(',') },
    repetitions: { type: 'string', default: '1' },
    model: { type: 'string', default: 'sonnet' },
    budget: { type: 'string', default: '0.5' },
    total: { type: 'string' },
    out: { type: 'string' },
  },
});
const names = flags.cases.split(',');
for (const name of names) orExit(() => caseOf(name));
const arms: Arm[] = flags.compare ? ['with', 'without'] : ['with'];
const runs = planRuns(names, arms, orExit(() => positive('repetitions', flags.repetitions, true)));
const budget = orExit(() => positive('budget', flags.budget));
const total = flags.total === undefined ? budget * runs.length : orExit(() => positive('total', flags.total ?? ''));

console.log(`Model ${flags.model}, ${runs.length} runs, at most about $${budget} each and $${total} in all (the agent's own estimate).`);
for (const name of names) console.log(`  ${name}: ${caseOf(name).about} (${runs.filter((r) => r.name === name).length} runs)`);
if (flags.run) playAll();
else console.log('\nNothing was started. Add --run to spend it.');

function playAll(): void {
  const work = realpathSync(mkdtempSync(join(tmpdir(), 'baseline-evals-')));
  const out = flags.out === undefined ? mkdtempSync(join(tmpdir(), 'baseline-evals-results-')) : resolve(flags.out);
  mkdirSync(out, { recursive: true });
  try {
    const template = buildTemplate(join(work, 'template'));
    const { results, missing } = playRound(runs, { budget, total }, (run) => play(run, template, join(work, labelOf(run)), out));
    const report = renderRound(results, missing);
    writeFileSync(join(out, 'report.md'), report);
    console.log(`\n${report}\nTranscripts and diffs: ${out}`);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

// One repository with its dependencies, copied for each run.
function buildTemplate(dir: string): string {
  must(process.execPath, [join(root, 'tools/init.ts'), dir, '--name', 'shop', '--modules', 'node-ts,claude', '--context', 'A small shop.', '--presets', root], root);
  must('git', ['init', '--quiet', '-b', 'main'], dir);
  must('pnpm', ['install'], dir);
  // `pnpm install` can edit its own config. Every case starts from a repository that passes its checks.
  must('pnpm', ['exec', 'vp', 'fmt'], dir);
  must('pnpm', ['exec', 'vp', 'check'], dir);
  return dir;
}

function play(run: Run, template: string, dir: string, out: string): RunResult {
  const { files, prompt, tasks, grade } = caseOf(run.name);
  cpSync(template, dir, { recursive: true, verbatimSymlinks: true });
  if (run.arm === 'without') for (const path of INSTRUCTIONS) rmSync(join(dir, path), { recursive: true, force: true });
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), content);
  }
  commitAll(dir);

  console.log(`${labelOf(run)}...`);
  const agent = spawnSync('claude', agentArgs(prompt, { model: flags.model, budget, personal: process.env['CLAUDE_CONFIG_DIR'] ?? join(homedir(), '.claude') }), {
    cwd: dir,
    encoding: 'utf8',
    env: agentEnv(process.env),
    input: '',
    maxBuffer: 256 * 1024 * 1024,
    timeout: RUN_MINUTES * 60_000,
  });
  const output = agent.stdout ?? '';
  const transcript = readTranscript(output);
  must('git', ['add', '-A'], dir);
  const diff = must('git', ['diff', '--cached', '--no-ext-diff', '--no-color', '--no-renames', '--src-prefix=a/', '--dst-prefix=b/', 'HEAD'], dir);
  writeFileSync(join(out, `${labelOf(run)}.jsonl`), output + (agent.stderr ?? ''));
  writeFileSync(join(out, `${labelOf(run)}.diff`), diff);

  // A run that does not say what it spent counts as its whole budget.
  const cost = transcript.cost ?? budget;
  if (transcript.error !== undefined) return { ...run, verdict: 'invalid', problems: [agent.error?.message ?? transcript.error], cost };
  const checks = Object.fromEntries(tasks.map((task) => [task, runTask(task, template, dir)]));
  const problems = grade({ reply: transcript.reply ?? '', toolCalls: transcript.toolCalls, diff, checks });
  return { ...run, verdict: problems.length === 0 ? 'pass' : 'fail', problems, cost };
}

function commitAll(dir: string): void {
  must('git', ['add', '-A'], dir);
  const identity = ['-c', 'user.name=evals', '-c', 'user.email=evals@example.com', '-c', 'commit.gpgsign=false', '-c', 'core.hooksPath=/dev/null'];
  must('git', [...identity, 'commit', '--quiet', '-m', 'feat: start'], dir);
}

// The command comes from the template: the agent may have changed the one in its repository.
function runTask(task: string, template: string, dir: string): number {
  const { tasks } = JSON.parse(readFileSync(join(template, '.baseline.json'), 'utf8')) as { tasks: Record<string, string> };
  return spawnSync('sh', ['-c', tasks[task] ?? 'false'], { cwd: dir, stdio: 'ignore', timeout: RUN_MINUTES * 60_000 }).status ?? 1;
}

function must(command: string, args: string[], cwd: string): string {
  const run = spawnSync(command, args, { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 });
  if (run.status !== 0) throw new Error(`${command} ${args[0]} failed: ${run.error?.message ?? run.stdout + run.stderr}`);
  return run.stdout;
}

function caseOf(name: string): Case {
  const found = Object.hasOwn(CASES, name) ? CASES[name] : undefined;
  if (found === undefined) throw new Error(`unknown case: ${name}. Cases: ${Object.keys(CASES).join(', ')}`);
  return found;
}

function positive(name: string, text: string, whole = false): number {
  const value = Number(text);
  if (!(value > 0) || !Number.isFinite(value) || (whole && !Number.isInteger(value))) throw new Error(`--${name} must be a positive ${whole ? 'whole ' : ''}number`);
  return value;
}
