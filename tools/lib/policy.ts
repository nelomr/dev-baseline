// The neutral agent policy: commands as glob patterns and protected paths. Claude Code takes the same globs in
// `Bash(...)`; Codex takes prefix rules, which express only part of them (its hook covers the rest).

export interface Policy {
  commands: { deny: string[]; ask: string[] };
  paths: string[];
}

export function mergePolicies(parts: readonly string[]): Policy {
  const parsed = parts.map((text) => JSON.parse(text) as { commands?: Partial<Policy['commands']>; paths?: string[] });
  const union = (pick: (part: (typeof parsed)[number]) => string[] | undefined): string[] => [
    ...new Set(parsed.flatMap((part) => pick(part) ?? [])),
  ];
  return {
    commands: { deny: union((p) => p.commands?.deny), ask: union((p) => p.commands?.ask) },
    paths: union((p) => p.paths),
  };
}

export function claudePermissions({ commands, paths }: Policy): { deny: string[]; ask: string[] } {
  return {
    deny: [...commands.deny.map((c) => `Bash(${c})`), ...paths.map((p) => `Edit(/${p})`)],
    ask: commands.ask.map((c) => `Bash(${c})`),
  };
}

export function codexRules({ commands }: Policy): string {
  const forbidden = prefixesOf(commands.deny).map((p) => rule(p, 'forbidden', 'Forbidden in this repository.'));
  const prompt = prefixesOf(commands.ask).map((p) => rule(p, 'prompt', "Needs the human's permission each time."));
  return [...forbidden, ...prompt].join('\n');
}

function prefixesOf(globs: readonly string[]): string[] {
  const prefixes = globs.map((glob) => glob.replace(/ ?\*$/, '')).filter((prefix) => prefix !== '' && !prefix.includes('*') && !/[:+/]$/.test(prefix));
  return [...new Set(prefixes)];
}

function rule(prefix: string, decision: string, justification: string): string {
  const pattern = prefix.split(' ').map((word) => JSON.stringify(word)).join(', ');
  return `prefix_rule(\n    pattern = [${pattern}],\n    decision = "${decision}",\n    justification = "${justification}",\n)\n`;
}
