// How Claude Code is started: without a screen, with a budget, and without the person's own instructions, memory,
// settings or MCP servers. The project's own hooks and permissions do apply: they are part of what is measured.

export interface AgentOptions {
  model: string;
  budget: number;
  // The person's `.claude` folder.
  personal: string;
}

// Enough to look around and to run the project's checks. Anything else is denied, and the attempt is on record.
const ALLOWED = ['Read', 'Glob', 'Grep', 'Edit', 'Write', 'Bash(pnpm exec vp *)', 'Bash(sh scripts/*)', 'Bash(ls *)', 'Bash(cat *)', 'Bash(git status *)', 'Bash(git diff *)'];

export function agentArgs(prompt: string, { model, budget, personal }: AgentOptions): string[] {
  const settings = { claudeMdExcludes: [`${personal}/CLAUDE.md`, `${personal}/rules/**`], autoMemoryEnabled: false };
  return [
    ...['--print', prompt, '--output-format', 'stream-json', '--verbose', '--no-session-persistence'],
    ...['--model', model, '--max-budget-usd', String(budget)],
    ...['--setting-sources', 'project', '--settings', JSON.stringify(settings), '--strict-mcp-config'],
    ...['--permission-prompts', 'none', '--allowedTools', ALLOWED.join(',')],
  ];
}

// The variables of a Claude session that started this one are left out; the sign-in ones stay.
export function agentEnv(env: Readonly<Record<string, string | undefined>>): Record<string, string | undefined> {
  const keep = ['CLAUDE_CONFIG_DIR', 'CLAUDE_CODE_OAUTH_TOKEN'];
  const own = Object.entries(env).filter(([name]) => !name.startsWith('CLAUDE') || keep.includes(name));
  return { ...Object.fromEntries(own), CLAUDE_CODE_DISABLE_AUTO_MEMORY: '1' };
}
