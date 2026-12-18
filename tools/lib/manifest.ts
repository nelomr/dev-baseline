// Manifest types (baseline.json shape) and the typed errors raised while reading it.
// STUB: types and error classes only; the tests agent drives the behavior.

export interface CheckBase {
  id: string;
  why: string;
  path: string;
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

export type Check =
  | FileExistsCheck
  | FileEqualsCheck
  | JsonIncludesCheck
  | TextIncludesCheck
  | MaxLinesCheck
  | AbsentCheck;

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
  checks: Check[];
}

export interface Manifest {
  version: string;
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
