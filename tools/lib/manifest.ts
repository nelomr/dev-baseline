// Manifest types (baseline.json shape) and the typed errors raised while reading it.

export interface CheckBase {
  id: string;
  why: string;
  // A path in the target, or `slot:<name>` for one the project may move (`.baseline.json` `slots`).
  path: string;
  // The check runs only when this file exists in the target; otherwise it is skipped.
  applies?: { exists: string };
  // Skipped when the project declares its own command for this task in `.baseline.json`.
  unlessTask?: string;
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

// The project declares a command for this task.
export interface TaskCheck extends CheckBase {
  kind: 'task';
  name: string;
}

export type Check =
  | FileExistsCheck
  | FileEqualsCheck
  | JsonIncludesCheck
  | TextIncludesCheck
  | MaxLinesCheck
  | AbsentCheck
  | LimitCheck
  | OpenspecDriftCheck
  | TaskCheck;

export interface FileEntry {
  src: string;
  dest: string;
  mode: 'copy' | 'template';
}

export interface Module {
  // core, ecosystem, ci, release, frontend...
  dimension: string;
  requires: string[];
  // Dimensions that need at least one chosen module.
  needs?: string[];
  files: FileEntry[];
  settingsFragment: string | null;
  gates?: string;
  // Lines this module adds to the core .gitignore.
  gitignore?: string;
  // JSON merged into package.json.
  packageJson?: string;
  tasks?: Record<string, string>;
  // Ecosystems: the CI job and the paths that need it. Release modules: the release jobs.
  ci?: { job: string; name?: string; match?: string; ignore?: string };
  // Ecosystems: the file that carries the version and the command that prints it.
  release?: { versionFile: string; versionCommand: string };
  checks: Check[];
}

export interface Manifest {
  version: string;
  // The exact OpenSpec CLI version, and the repository that holds `presets/` and `schemas/`.
  openspec: { version: string; presets: string };
  placeholders: string[];
  slots: Record<string, string>;
  aliases: Record<string, string[]>;
  modules: Record<string, Module>;
}

export class UnknownModuleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnknownModuleError';
  }
}

export class IncompatibleModulesError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'IncompatibleModulesError';
  }
}

export class MissingPlaceholderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MissingPlaceholderError';
  }
}
