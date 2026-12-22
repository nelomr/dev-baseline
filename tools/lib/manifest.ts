// Manifest types (baseline.json shape) and the typed errors raised while reading it.
// STUB: types and error classes only; the tests agent drives the behavior.

export interface CheckBase {
  id: string;
  why: string;
  path: string;
  // The check runs only when this file exists in the target; otherwise it is skipped.
  applies?: { exists: string };
}

export interface FileExistsCheck extends CheckBase {
  kind: 'file-exists';
}

export interface FileEqualsCheck extends CheckBase {
  kind: 'file-equals';
  src: string;
}

export interface JsonIncludesCheck extends CheckBase {
  kind: 'json-includes';
  pointer: string;
  values: string[];
}

export interface TextIncludesCheck extends CheckBase {
  kind: 'text-includes';
  values: string[];
}

export interface MaxLinesCheck extends CheckBase {
  kind: 'max-lines';
  max: number;
}

export interface AbsentCheck extends CheckBase {
  kind: 'absent';
}

// A number read from the file: the first capture group of `extract` (multiline regex, first match).
// A stricter value passes.
export type LimitCheck = CheckBase & {
  kind: 'limit';
  extract: string;
} & ({ max: number } | { min: number });

// Runs the pinned OpenSpec CLI, so it is skipped unless the caller allows running commands.
export interface OpenspecDriftCheck extends CheckBase {
  kind: 'openspec-drift';
}

export type Check =
  | FileExistsCheck
  | FileEqualsCheck
  | JsonIncludesCheck
  | TextIncludesCheck
  | MaxLinesCheck
  | AbsentCheck
  | LimitCheck
  | OpenspecDriftCheck;

export interface FileEntry {
  src: string;
  dest: string;
  mode: 'copy' | 'template';
}

export interface Profile {
  requires: string[];
  files: FileEntry[];
  settingsFragment: string | null;
  gates?: string;
  // Lines this profile adds to the core .gitignore.
  gitignore?: string;
  checks: Check[];
}

export interface Manifest {
  version: string;
  // The exact OpenSpec CLI version, and the repository that holds `presets/` and `schemas/`.
  openspec: { version: string; presets: string };
  placeholders: string[];
  profiles: Record<string, Profile>;
}

export class UnknownProfileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnknownProfileError';
  }
}

export class MissingPlaceholderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingPlaceholderError';
  }
}
