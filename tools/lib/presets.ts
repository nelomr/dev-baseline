// Where a repository links the shared OpenSpec presets from, as the body of a `presets` entry in its config.

export function repoSource(repo: string, sha: string): string {
  if (!/^[0-9a-f]{40}$/.test(sha)) throw new Error(`presets need a full commit sha, got "${sha}"`);
  return `repo: ${repo}\n    sha: "${sha}"`;
}

export function folderSource(folder: string): string {
  return `path: ${JSON.stringify(folder)}`;
}
