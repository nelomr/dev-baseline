// Module resolution: expands aliases and `requires`, and refuses choices that cannot work together.

import { IncompatibleModulesError, UnknownModuleError } from './manifest.ts';
import type { Manifest } from './manifest.ts';

export const EXCLUSIVE: readonly string[] = ['release'];

export function resolveModules(manifest: Manifest, requested: readonly string[]): string[] {
  const resolved: string[] = [];
  for (const name of ['core', ...requested].flatMap((n) => expand(manifest, n))) add(manifest, name, resolved);
  refuseIncompatible(manifest, resolved);
  return resolved;
}

function expand(manifest: Manifest, name: string): readonly string[] {
  return Object.hasOwn(manifest.aliases, name) ? (manifest.aliases[name] ?? []) : [name];
}

function add(manifest: Manifest, name: string, resolved: string[]): void {
  if (resolved.includes(name)) return;
  const module = Object.hasOwn(manifest.modules, name) ? manifest.modules[name] : undefined;
  if (module === undefined) {
    throw new UnknownModuleError(`unknown module: ${name} (known: ${Object.keys(manifest.modules).join(', ')})`);
  }
  for (const required of module.requires) add(manifest, required, resolved);
  resolved.push(name);
}

function refuseIncompatible(manifest: Manifest, resolved: readonly string[]): void {
  const inDimension = (dimension: string): string[] =>
    resolved.filter((name) => manifest.modules[name]?.dimension === dimension);
  for (const dimension of EXCLUSIVE) {
    const chosen = inDimension(dimension);
    if (chosen.length > 1) {
      throw new IncompatibleModulesError(`only one ${dimension} module is allowed, got ${chosen.join(' and ')}`);
    }
  }
  for (const name of resolved) {
    for (const need of manifest.modules[name]?.needs ?? []) {
      if (inDimension(need).length === 0) throw new IncompatibleModulesError(`${name} needs one ${need} module`);
    }
  }
}
