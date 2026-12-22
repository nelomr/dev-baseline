// Manifest types (baseline.json shape) and the typed errors raised while reading it.

import type { Tier } from './risk.ts';

export type Severity = 'critical' | 'required' | 'recommended';

export interface CheckBase {
  id: string;
  why: string;
  // `required` when absent.
  severity?: Severity;
  // How to meet it, when the kind of check does not say enough.
  fix?: string;
  // A path in the target, or `slot:<name>` for one the project may move (`.baseline.json` `slots`).
  path: string;
  // The check runs only when this file exists in the target and the risk map has an area of this tier; otherwise it
  // is skipped.
  applies?: { exists?: string; tier?: Tier };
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

// A baseline block of a document. It must equal the one in `src`, or only exist when that one has placeholders.
export interface BlockCheck extends CheckBase {
  kind: 'block';
  src: string;
  block: string;
}

export interface MaxBytesCheck extends CheckBase {
  kind: 'max-bytes';
  max: number;
}

// The risk map of `.baseline.json`: valid, or with its critical areas wired to the `mutate` task.
export interface RiskCheck extends CheckBase {
  kind: 'risk';
  rule: 'map' | 'mutate';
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
  | TaskCheck
  | BlockCheck
  | MaxBytesCheck
  | RiskCheck;

// Who a file belongs to once written, for upgrades: the baseline (`managed`, the default), the baseline only between
// its markers (`blocks`), both, each adding entries (`union`), or the project (`seed`).
export type Ownership = 'managed' | 'blocks' | 'union' | 'seed';

export interface FileEntry {
  src: string;
  dest: string;
  mode: 'copy' | 'template';
  own?: Ownership;
}

export interface Module {
  // core, ecosystem, ci, release, frontend...
  dimension: string;
  requires: string[];
  // The repository uses this module when one of these paths exists.
  detect?: string[];
  // Dimensions that need at least one chosen module.
  needs?: string[];
  files: FileEntry[];
  // Claude Code settings this module adds, besides the permissions, which come from the policy.
  settingsFragment: string | null;
  // Part of the agent policy (`tools/lib/policy.ts`).
  policy?: string;
  // Rules added to AGENTS.md after the precedence block.
  rules?: string;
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

// How each agent enforces a policy, and what catches it when the agent does not.
export interface Enforcement {
  policy: string;
  levels: Record<string, string>;
  backstop: string;
}

export interface Manifest {
  version: string;
  // The exact OpenSpec CLI version, and the repository that holds `presets/` and `schemas/`.
  openspec: { version: string; presets: string };
  placeholders: string[];
  slots: Record<string, string>;
  aliases: Record<string, string[]>;
  enforcement: Enforcement[];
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
