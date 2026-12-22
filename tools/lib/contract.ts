// The task contract of a repository: neutral task names mapped to its commands, and the paths of its hooks.

export interface Contract {
  tasks: Record<string, unknown>;
  slots: Record<string, string>;
  risk?: unknown;
}

export function readContract(baseline: string | undefined): Contract {
  const parsed = asRecord(parse(baseline));
  const slots = Object.entries(asRecord(parsed['slots'])).filter((e): e is [string, string] => isText(e[1]));
  return { tasks: asRecord(parsed['tasks']), slots: Object.fromEntries(slots), risk: parsed['risk'] };
}

// A task is one command, or one per ecosystem. Anything else declares nothing.
export function commandsOf(task: unknown): string[] {
  const commands: unknown[] = Array.isArray(task) ? task : [task];
  return commands.every(isText) ? commands : [];
}

function parse(text: string | undefined): unknown {
  try {
    return JSON.parse(text ?? '{}');
  } catch {
    return {};
  }
}

function asRecord(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim() !== '';
}
