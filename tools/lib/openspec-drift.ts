// Reads `openspec update --dry-run --json`: what OpenSpec would change in the repository. Its exit code is 0
// even with pending changes, and `changes` also lists the user's own config, outside the repository.

interface Change {
  path: string;
  action: string;
}

interface Report {
  changes: Change[];
  failures: unknown[];
}

export function driftOf(text: string): { ok: boolean; detail: string } {
  const report = parse(text);
  if (report === undefined) return { ok: false, detail: 'openspec gave no readable report' };
  if (report.failures.length > 0) {
    return { ok: false, detail: `openspec reported failures: ${JSON.stringify(report.failures)}` };
  }
  const pending = report.changes.filter(({ path }) => !/^[~/]/.test(path));
  if (pending.length === 0) return { ok: true, detail: '' };
  return { ok: false, detail: `pending: ${pending.map((c) => `${c.action} ${c.path}`).join(', ')}` };
}

function parse(text: string): Report | undefined {
  try {
    // Any other shape of `changes` throws in `every`, and is unreadable too.
    const report = JSON.parse(text) as Report;
    const readable = Array.isArray(report.failures) && report.changes.every((c) => typeof c.path === 'string');
    return readable ? report : undefined;
  } catch {
    return undefined;
  }
}
