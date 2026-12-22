// Pure planning of an init run: what to write, what to link, what conflicts.

import { extractBlock } from './gates.ts';
import type { Manifest, Profile } from './manifest.ts';
import { fillPlaceholders } from './placeholders.ts';
import { mergeSettings } from './settings.ts';
import type { Settings } from './settings.ts';

export interface InitInput {
  manifest: Manifest;
  profiles: readonly string[];
  values: Readonly<Record<string, string>>;
  readSource: (path: string) => string;
  targetHas: (path: string) => boolean;
}

export interface InitPlan {
  writes: { dest: string; content: string }[];
  links: { path: string; target: string }[];
  conflicts: string[];
}

const SETTINGS_DEST = '.claude/settings.json';
const GITIGNORE_DEST = '.gitignore';
const BASELINE_DEST = '.baseline.json';
const SKILLS_PREFIX = '.agents/skills/';

export function planInit(input: InitInput): InitPlan {
  const { manifest, profiles, targetHas } = input;
  const selected = profiles.map((name) => profileOf(manifest, name));
  const values = { ...input.values, ...gateValues(selected, input.readSource) };
  const settings = mergedSettings(selected, input.readSource);
  const ignored = selected.flatMap((p) => (p.gitignore === undefined ? [] : [input.readSource(p.gitignore)]));
  const writes = selected.flatMap((profile) =>
    profile.files.map((file) => {
      const content = contentOf(file, values, manifest.placeholders, settings, input.readSource);
      return { dest: file.dest, content: file.dest === GITIGNORE_DEST ? [content, ...ignored].join('\n') : content };
    }),
  );
  writes.push({ dest: BASELINE_DEST, content: baselineContent(manifest.version, profiles) });
  const conflicts = writes.filter((w) => targetHas(w.dest)).map((w) => w.dest);
  return {
    writes: writes.filter((w) => !conflicts.includes(w.dest)),
    links: skillLinks(writes.map((w) => w.dest)),
    conflicts,
  };
}

function profileOf(manifest: Manifest, name: string): Profile {
  const profile = manifest.profiles[name];
  if (profile === undefined) throw new Error(`unknown profile: ${name}`);
  return profile;
}

function gateValues(
  selected: readonly Profile[],
  readSource: (path: string) => string,
): Record<string, string> {
  const documents = selected.flatMap((p) => (p.gates === undefined ? [] : [readSource(p.gates)]));
  const joined = (block: 'GATES' | 'COMMANDS'): string =>
    documents.map((doc) => extractBlock(doc, block)).filter((text) => text !== '').join('\n');
  return { GATES: joined('GATES'), COMMANDS: joined('COMMANDS') };
}

function mergedSettings(
  selected: readonly Profile[],
  readSource: (path: string) => string,
): string {
  const [first, ...rest] = selected;
  const core = JSON.parse(readSource(settingsSourceOf(first))) as Settings;
  const fragments = rest.flatMap((p) => (p.settingsFragment === null ? [] : [p.settingsFragment]));
  const merged = fragments.reduce(
    (acc, path) => mergeSettings(acc, JSON.parse(readSource(path)) as Settings),
    core,
  );
  return JSON.stringify(merged, null, 2) + '\n';
}

function settingsSourceOf(profile: Profile | undefined): string {
  const entry = profile?.files.find((f) => f.dest === SETTINGS_DEST);
  if (entry === undefined) throw new Error(`first profile has no ${SETTINGS_DEST} file`);
  return entry.src;
}

function contentOf(
  file: { src: string; dest: string; mode: 'copy' | 'template' },
  values: Readonly<Record<string, string>>,
  names: readonly string[],
  settings: string,
  readSource: (path: string) => string,
): string {
  if (file.dest === SETTINGS_DEST) return settings;
  const source = readSource(file.src);
  return file.mode === 'template' ? fillPlaceholders(source, values, names) : source;
}

function baselineContent(version: string, profiles: readonly string[]): string {
  return JSON.stringify({ version, profiles }, null, 2) + '\n';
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
