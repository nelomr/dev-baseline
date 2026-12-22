// JSON as formatters write it: objects on several lines, an array on one line when it fits.

const WIDTH = 100;

export function formatJson(value: unknown): string {
  return write(value, '', 0) + '\n';
}

// `used` is what the line already holds before the value, its comma included.
function write(value: unknown, indent: string, used: number): string {
  if (typeof value !== 'object' || value === null) return JSON.stringify(value);
  const inner = `${indent}  `;
  if (Array.isArray(value)) {
    const line = `[${value.map((v) => JSON.stringify(v)).join(', ')}]`;
    if (used + line.length <= WIDTH) return line;
    return `[\n${value.map((v) => inner + write(v, inner, inner.length + 1)).join(',\n')}\n${indent}]`;
  }
  const entries = Object.entries(value).filter(([, v]) => v !== undefined);
  if (entries.length === 0) return '{}';
  const lines = entries.map(([key, v]) => {
    const start = `${inner}${JSON.stringify(key)}: `;
    return start + write(v, inner, start.length + 1);
  });
  return `{\n${lines.join(',\n')}\n${indent}}`;
}
