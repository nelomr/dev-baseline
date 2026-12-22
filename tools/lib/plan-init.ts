// Pure planning of an init run: what to write, what to link, what conflicts.

import { formatJson } from './format-json.ts';
import { extractBlock } from './gates.ts';
import type { FileEntry, Manifest, Module, Ownership } from './manifest.ts';
import { mergePackageJson } from './package-json.ts';
import { claudePermissions, codexRules, mergePolicies } from './policy.ts';
import type { Policy } from './policy.ts';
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
  // The project's own tasks, when it has them.
  tasks?: Tasks;
}

export interface InitPlan {
  writes: { dest: string; content: string; own: Ownership }[];
  links: { path: string; target: string }[];
  conflicts: string[];
}

type ReadSource = InitInput['readSource'];

const BASELINE_DEST = '.baseline.json';
const SKILLS_PREFIX = '.agents/skills/';

// Files built from the parts of several modules instead of one source.
const COMPOSED: Record<string, (source: string, selected: readonly Module[], read: ReadSource) => string> = {
  '.claude/settings.json': (source, selected, read) => {
    const permissions = claudePermissions(policyOf(selected, read));
    const parts: Settings[] = [{ permissions }, ...partsOf(selected, 'settingsFragment', read).map((p) => JSON.parse(p) as Settings)];
    return JSON.stringify(parts.reduce(mergeSettings, JSON.parse(source) as Settings), null, 2) + '\n';
  },
  '.codex/rules/baseline.rules': (source, selected, read) => `${source}\n${codexRules(policyOf(selected, read))}`,
  'scripts/agent-policy.json': (_, selected, read) => formatJson(policyOf(selected, read)),
  '.github/CODEOWNERS': (source, selected, read) =>
    source + policyOf(selected, read).paths.map((p) => `# /${p.replace(/\*\*$/, '')} @OWNER\n`).join(''),
  '.gitignore': (source, selected, read) => [source, ...partsOf(selected, 'gitignore', read)].join('\n'),
  'package.json': (source, selected, read) => mergePackageJson(source, partsOf(selected, 'packageJson', read)),
  '.github/workflows/ci.yml': (source, selected, read) => composeCi(source, selected, read),
};

function partsOf(selected: readonly Module[], key: 'settingsFragment' | 'gitignore' | 'packageJson' | 'policy' | 'rules', read: ReadSource): string[] {
  return selected.flatMap((module) => {
    const path = module[key];
    return path === undefined || path === null ? [] : [read(path)];
  });
}

function policyOf(selected: readonly Module[], read: ReadSource): Policy {
  return mergePolicies(partsOf(selected, 'policy', read));
}

export function planInit(input: InitInput): InitPlan {
  const { manifest, modules, targetHas, readSource } = input;
  const selected = modules.map((name) => moduleOf(manifest, name));
  const tasks = input.tasks ?? tasksOf(selected);
  const values = { ...input.values, ...valuesOf(manifest, selected, tasks, readSource) };
  const writes = selected.flatMap((module) =>
    module.files.map((file): InitPlan['writes'][number] => ({
      dest: file.dest,
      own: file.own ?? 'managed',
      content: contentOf(file, selected, values, manifest.placeholders, readSource),
    })),
  );
  const baseline = { version: manifest.version, modules, tasks, slots: manifest.slots, risk: { default: 'standard', areas: {} } };
  writes.push({ dest: BASELINE_DEST, content: formatJson(baseline), own: 'seed' });
  const conflicts = writes.filter((w) => targetHas(w.dest)).map((w) => w.dest);
  return {
    writes: writes.filter((w) => !conflicts.includes(w.dest)),
    links: modules.includes('claude') ? skillLinks(writes.map((w) => w.dest)) : [],
    conflicts,
  };
}

function moduleOf(manifest: Manifest, name: string): Module {
  const module = manifest.modules[name];
  if (module === undefined) throw new Error(`unknown module: ${name}`);
  return module;
}

function valuesOf(manifest: Manifest, selected: readonly Module[], tasks: Tasks, readSource: ReadSource): Record<string, string> {
  const gates = selected.flatMap((m) => (m.gates === undefined ? [] : [extractBlock(readSource(m.gates), 'GATES')]));
  const releases = selected.flatMap((m) => (m.release === undefined ? [] : [m.release]));
  return {
    GATES: gates.filter((text) => text !== '').join('\n'),
    COMMANDS: Object.entries(tasks).map(([name, task]) => `- \`${name}\`: ${[task].flat().map((c) => `\`${c}\``).join(', ')}`).join('\n'),
    BASELINE_REPO: manifest.openspec.presets,
    OWNER_RULES: partsOf(selected, 'rules', readSource).join(''),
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
