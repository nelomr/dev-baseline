// Merges a settings fragment into a base settings object.

export type Settings = Record<string, unknown>;

type Permissions = Record<string, string[]>;

export function mergeSettings(base: Settings, fragment: Settings): Settings {
  const merged: Settings = { ...base };
  if (fragment['permissions'] !== undefined) {
    merged['permissions'] = mergePermissions(
      base['permissions'] as Permissions | undefined,
      fragment['permissions'] as Permissions,
    );
  }
  if (fragment['env'] !== undefined) {
    merged['env'] = { ...(base['env'] as object | undefined), ...(fragment['env'] as object) };
  }
  return merged;
}

function mergePermissions(base: Permissions = {}, fragment: Permissions): Permissions {
  const merged: Permissions = {};
  for (const key of new Set([...Object.keys(base), ...Object.keys(fragment)])) {
    merged[key] = [...new Set([...(base[key] ?? []), ...(fragment[key] ?? [])])];
  }
  return merged;
}
