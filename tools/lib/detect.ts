// Infers the modules of a repository from its files (`detect` in the manifest).

import type { Manifest } from './manifest.ts';
import { EXCLUSIVE } from './modules.ts';

type Exists = (path: string) => boolean;

export function detectModules(manifest: Manifest, exists: Exists): string[] {
  const taken = new Set<string>();
  const found = Object.entries(manifest.modules).filter(([, module]) => {
    if (module.detect?.some(exists) !== true || taken.has(module.dimension)) return false;
    if (EXCLUSIVE.includes(module.dimension)) taken.add(module.dimension);
    return true;
  });
  const dimensions = new Set(found.map(([, module]) => module.dimension));
  return found.filter(([, module]) => (module.needs ?? []).every((need) => dimensions.has(need))).map(([name]) => name);
}

// Before 0.6 no agent was named, and a list may leave it out: then the files of the repository say which.
export function withAgents(manifest: Manifest, names: readonly string[], fallback: readonly string[]): string[] {
  const isAgent = (name: string): boolean => manifest.modules[name]?.dimension === 'agent';
  return names.some(isAgent) ? [...names] : [...names, ...fallback.filter(isAgent)];
}
