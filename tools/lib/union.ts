// Adds to a list-like file what the baseline has and the project lacks. The project's own values win.

import { formatJson } from './format-json.ts';

type Json = Record<string, unknown>;

// Undefined when the current text cannot be read as what the baseline's is.
export function unionOf(current: string, next: string): string | undefined {
  const theirs = parse(next);
  if (theirs === undefined) return unionOfLines(current, next);
  const ours = parse(current);
  if (ours === undefined) return undefined;
  const merged = merge(ours, theirs);
  return JSON.stringify(merged) === JSON.stringify(ours) ? current : formatJson(merged);
}

function merge(ours: Json, theirs: Json): Json {
  const merged: Json = { ...ours };
  for (const [key, value] of Object.entries(theirs)) {
    const own = merged[key];
    if (own === undefined) merged[key] = value;
    else if (Array.isArray(own) && Array.isArray(value)) merged[key] = unionOfArrays(own, value);
    else if (isObject(own) && isObject(value)) merged[key] = merge(own, value);
  }
  return merged;
}

function unionOfArrays(ours: readonly unknown[], theirs: readonly unknown[]): unknown[] {
  const known = new Set(ours.map((v) => JSON.stringify(v)));
  return [...ours, ...theirs.filter((v) => !known.has(JSON.stringify(v)))];
}

// Comments of the baseline are left out: only the lines that do something are added. They go first, because the last
// match wins in a `.gitignore` and the project's lines must keep the last word.
function unionOfLines(current: string, next: string): string {
  const known = new Set(current.split('\n').map((line) => line.trim()));
  const missing = next.split('\n').filter((line) => line.trim() !== '' && !line.startsWith('#') && !known.has(line.trim()));
  return missing.length === 0 ? current : `${missing.join('\n')}\n${current}`;
}

function parse(text: string): Json | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return isObject(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

function isObject(value: unknown): value is Json {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
