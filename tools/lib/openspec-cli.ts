// What the baseline asks of the OpenSpec CLI: the agents it configures and the workflows it installs.

export const AGENTS = ['claude', 'codex', 'antigravity'] as const;
export type Agent = (typeof AGENTS)[number];

// The ones docs/process/orchestration.md delegates to. OpenSpec's default set has no `verify`.
const WORKFLOWS = ['propose', 'explore', 'apply', 'sync', 'archive', 'verify'];

export const SKILLS = [
  'openspec',
  'openspec-explore',
  'openspec-propose',
  'openspec-apply-change',
  'openspec-verify-change',
  'openspec-sync-specs',
  'openspec-archive-change',
];

export function parseAgents(list: string): Agent[] {
  return list.split(',').map((entry) => {
    const agent = AGENTS.find((name) => name === entry.trim());
    if (agent === undefined) throw new Error(`unknown agent "${entry.trim()}": use ${AGENTS.join(', ')}`);
    return agent;
  });
}

export function profileConfig(): string {
  return JSON.stringify({ featureFlags: {}, profile: 'custom', workflows: WORKFLOWS });
}
