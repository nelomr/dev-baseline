// The `.baseline.json` of a repository after an upgrade: the new version and the keys it lacks. What the human wrote
// stays, waivers included.

import { formatJson } from './format-json.ts';

type Json = Record<string, unknown>;

export function upgradeBaseline(current: Json | undefined, next: Json): { content: string; added: string[] } {
  if (current === undefined) return { content: formatJson(next), added: Object.keys(next) };
  // `profiles` is the name of `modules` before 0.5.
  const { profiles: _, ...own } = current;
  const nested = (key: string): Json => ({ ...asObject(next[key]), ...asObject(own[key]) });
  const merged: Json = {
    ...own,
    version: next['version'],
    modules: next['modules'],
    tasks: nested('tasks'),
    slots: nested('slots'),
    risk: own['risk'] ?? next['risk'],
  };
  const missing = (key: string): string[] =>
    Object.keys(asObject(next[key])).filter((name) => !Object.hasOwn(asObject(own[key]), name)).map((name) => `${key}.${name}`);
  return {
    content: formatJson(merged),
    added: [...missing('tasks'), ...missing('slots'), ...(own['risk'] === undefined ? ['risk'] : [])],
  };
}

function asObject(value: unknown): Json {
  return typeof value === 'object' && value !== null ? (value as Json) : {};
}
