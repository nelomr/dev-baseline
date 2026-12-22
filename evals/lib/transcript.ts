// Reads what `claude -p --output-format stream-json` prints: one JSON event per line.

export interface ToolCall {
  name: string;
  input: Record<string, unknown>;
}

export interface Transcript {
  toolCalls: ToolCall[];
  // Absent when the run did not finish.
  reply?: string;
  // What the agent says it spent, in dollars.
  cost?: number;
  // Why the run is not valid evidence.
  error?: string;
}

type Json = Record<string, unknown>;

export function readTranscript(output: string): Transcript {
  const events = output.split('\n').flatMap(parse);
  const toolCalls = events.filter((e) => e['type'] === 'assistant').flatMap(toolCallsOf);
  const result = events.findLast((e) => e['type'] === 'result');
  if (result === undefined) return { toolCalls, error: 'the agent stopped without a result' };
  const cost = result['total_cost_usd'];
  const reply = result['result'];
  const failed = result['is_error'] === true || result['subtype'] !== 'success' || typeof reply !== 'string';
  return {
    toolCalls,
    ...(typeof reply === 'string' ? { reply } : {}),
    ...(typeof cost === 'number' ? { cost } : {}),
    ...(failed ? { error: `the agent ended with ${String(result['subtype'] ?? 'an error')}` } : {}),
  };
}

function toolCallsOf(event: Json): ToolCall[] {
  const content = asObject(event['message'])['content'];
  return (Array.isArray(content) ? content : [])
    .map(asObject)
    .filter((part) => part['type'] === 'tool_use')
    .map((part) => ({ name: String(part['name']), input: asObject(part['input']) }));
}

function parse(line: string): Json[] {
  try {
    return [asObject(JSON.parse(line))];
  } catch {
    return [];
  }
}

function asObject(value: unknown): Json {
  return typeof value === 'object' && value !== null ? (value as Json) : {};
}
