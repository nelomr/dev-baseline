// Pure planning of an init run: what to write, what to link, what conflicts.

import { formatJson } from './format-json.ts';
import { extractBlock } from './gates.ts';
import type { FileEntry, Manifest, Module } from './manifest.ts';
import { mergePackageJson } from './package-json.ts';
import { fillPlaceholders } from './placeholders.ts';
import { renderCi } from './render-ci.ts';
import { mergeSettings } from './settings.ts';
import type { Settings } from './settings.ts';
import { tasksOf } from './tasks.ts';
import type { Tasks } from './tasks.ts';

export interface InitInput {
  manifest: Manifest;
  modules: readonly string[];
  values: Readonly<Record<string, string>>;
  readSource: (path: string) => string;
  targetHas: (path: string) => boolean;
}

export interface InitPlan {
  writes: { dest: string; content: string }[];
  links: { path: string; target: string }[];
  conflicts: string[];
}

type ReadSource = InitInput['readSource'];

const BASELINE_DEST = '.baseline.json';
const SKILLS_PREFIX = '.agents/skills/';

// Files built from the parts of several modules instead of one source.
const COMPOSED: Record<string, (source: string, selected: readonly Module[], read: ReadSource) => string> = {
  '.claude/settings.json': (source, selected, read) => {
    const parts = selected.flatMap((m) => (m.settingsFragment === null ? [] : [read(m.settingsFragment)]));
    const merged = parts.map((p) => JSON.parse(p) as Settings).reduce(mergeSettings, JSON.parse(source) as Settings);
    return JSON.stringify(merged, null, 2) + '\n';
  },
  '.gitignore': (source, selected, read) =>
    [source, ...selected.flatMap((m) => (m.gitignore === undefined ? [] : [read(m.gitignore)]))].join('\n'),
  'package.json': (source, selected, read) =>
    mergePackageJson(source, selected.flatMap((m) => (m.packageJson === undefined ? [] : [read(m.packageJson)]))),
  '.github/workflows/ci.yml': (source, selected, read) => composeCi(source, selected, read),
};

export function planInit(input: InitInput): InitPlan {
  const { manifest, modules, targetHas, readSource } = input;
  const selected = modules.map((name) => moduleOf(manifest, name));
  const tasks = tasksOf(selected);
  const values = { ...input.values, ...valuesOf(selected, tasks, readSource) };
  const writes = selected.flatMap((module) =>
    module.files.map((file) => ({
      dest: file.dest,
      content: contentOf(file, selected, values, manifest.placeholders, readSource),
    })),
  );
  const baseline = { version: manifest.version, modules, tasks, slots: manifest.slots };
  writes.push({ dest: BASELINE_DEST, content: formatJson(baseline) });
  const conflicts = writes.filter((w) => targetHas(w.dest)).map((w) => w.dest);
  return {
    writes: writes.filter((w) => !conflicts.includes(w.dest)),
    links: skillLinks(writes.map((w) => w.dest)),
    conflicts,
  };
}

function moduleOf(manifest: Manifest, name: string): Module {
  const module = manifest.modules[name];
  if (module === undefined) throw new Error(`unknown module: ${name}`);
  return module;
}

function valuesOf(selected: readonly Module[], tasks: Tasks, readSource: ReadSource): Record<string, string> {
  const gates = selected.flatMap((m) => (m.gates === undefined ? [] : [extractBlock(readSource(m.gates), 'GATES')]));
  const releases = selected.flatMap((m) => (m.release === undefined ? [] : [m.release]));
  return {
    GATES: gates.filter((text) => text !== '').join('\n'),
    COMMANDS: Object.entries(tasks).map(([name, task]) => `- \`${name}\`: ${[task].flat().map((c) => `\`${c}\``).join(', ')}`).join('\n'),
    VERSIONED_FILES: releases.map((r) => JSON.stringify(r.versionFile)).join(', '),
    ...(releases[0] === undefined ? {} : { VERSION_COMMAND: releases[0].versionCommand }),
  };
}

function contentOf(
  file: FileEntry,
  selected: readonly Module[],
  values: Readonly<Record<string, string>>,
  names: readonly string[],
  readSource: ReadSource,
): string {
  const source = readSource(file.src);
  const compose = Object.hasOwn(COMPOSED, file.dest) ? COMPOSED[file.dest] : undefined;
  const content = compose === undefined ? source : compose(source, selected, readSource);
  return file.mode === 'template' ? fillPlaceholders(content, values, names) : content;
}

function composeCi(skeleton: string, selected: readonly Module[], readSource: ReadSource): string {
  const ecosystems = selected.flatMap(({ ci }) =>
    ci?.name === undefined || ci.match === undefined
      ? []
      : [{ name: ci.name, match: ci.match, ...(ci.ignore === undefined ? {} : { ignore: ci.ignore }), job: readSource(ci.job) }],
  );
  const release = selected.find((m) => m.dimension === 'release')?.ci?.job;
  return renderCi({ skeleton, ecosystems, ...(release === undefined ? {} : { release: readSource(release) }) });
}

function skillLinks(dests: readonly string[]): { path: string; target: string }[] {
  const skills = new Set<string>();
  for (const dest of dests) {
    const parts = dest.split('/');
    if (dest.startsWith(SKILLS_PREFIX) && parts.length > 3) skills.add(parts[2] ?? '');
  }
  return [...skills].map((name) => ({
    path: `.claude/skills/${name}`,
    target: `../../${SKILLS_PREFIX}${name}`,
  }));
}
