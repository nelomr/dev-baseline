// Profile resolution: expands requested profiles with their `requires` closure.

import { UnknownProfileError } from './manifest.ts';
import type { Manifest } from './manifest.ts';

export function resolveProfiles(manifest: Manifest, requested: readonly string[]): string[] {
  const resolved: string[] = [];
  for (const name of requested) addWithRequires(manifest, name, resolved);
  return resolved;
}

function addWithRequires(manifest: Manifest, name: string, resolved: string[]): void {
  if (resolved.includes(name)) return;
  const profile = manifest.profiles[name];
  if (profile === undefined) throw new UnknownProfileError(`unknown profile: ${name}`);
  for (const required of profile.requires) addWithRequires(manifest, required, resolved);
  resolved.push(name);
}
