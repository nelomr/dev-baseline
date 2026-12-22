// Merges the package.json parts of the chosen modules into the ecosystem's one.

type Json = Record<string, unknown>;

export function mergePackageJson(base: string, parts: readonly string[]): string {
  if (parts.length === 0) return base;
  const merged = parts.map((p) => JSON.parse(p) as Json).reduce(mergePart, JSON.parse(base) as Json);
  return JSON.stringify(merged, null, 2) + '\n';
}

function mergePart(base: Json, part: Json): Json {
  const merged = { ...base };
  for (const [key, value] of Object.entries(part)) {
    const joined = { ...(base[key] as object | undefined), ...(value as object) };
    merged[key] = key.endsWith('ependencies') ? sorted(joined) : joined;
  }
  return merged;
}

function sorted(entries: object): object {
  return Object.fromEntries(Object.entries(entries).toSorted(([a], [b]) => (a < b ? -1 : 1)));
}
