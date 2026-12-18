#!/usr/bin/env node
// Fail when a Rust domain file imports an adapter, I/O, runtime, framework or wall-clock name.
// Scans crates/*/*/src/domain/**/*.rs and verticals/*/crates/*/src/domain/**/*.rs by string matching
// plus the module root src/domain.rs, by string matching (no Rust parser). Trimmed lines starting with
// `//` are skipped. A `use` statement is joined up to its `;`, its `{}` groups are expanded into full
// paths and each path is matched; the statement's first line is reported.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

export type Violation = { file: string; line: number; forbidden: string };

const ZONES = ["crates", "verticals"];
const SKIP = new Set(["target", "node_modules", "dist"]);
const DOMAIN_PATH =
  /^(crates\/[^/]+\/[^/]+|verticals\/[^/]+\/crates\/[^/]+)\/src\/(?:domain\/.+|domain)\.rs$/;
const CRATE_NAMES = new Set(["tokio", "tauri", "reqwest", "rusqlite"]);
const USE_KEYWORD = /^use\s/;
const VISIBILITY = /^pub[\s(]/;
const FORBIDDEN = [
  "crate::adapters",
  "super::adapters",
  "std::fs",
  "std::net",
  "std::process",
  "tokio",
  "tauri",
  "reqwest",
  "rusqlite",
  "SystemTime::now",
  "Instant::now",
  "Utc::now",
  "Local::now",
];
const WORD_CHAR = /\w/;

const containsWord = (text: string, name: string): boolean => {
  for (let at = text.indexOf(name); at !== -1; at = text.indexOf(name, at + 1)) {
    const before = text.charAt(at - 1);
    const after = text.charAt(at + name.length);
    if (!WORD_CHAR.test(before) && !WORD_CHAR.test(after)) return true;
  }
  return false;
};

const rustFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    if (SKIP.has(entry.name)) return [];
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return rustFiles(path);
    return entry.name.endsWith(".rs") ? [path] : [];
  });

const domainFiles = (root: string): string[] =>
  ZONES.map((zone) => join(root, zone))
    .filter((dir) => existsSync(dir))
    .flatMap(rustFiles)
    .map((file) => relative(root, file).split(sep).join("/"))
    .filter((file) => DOMAIN_PATH.test(file));

type Chunk = { line: number; text: string; isUse: boolean };

const isComment = (text: string): boolean => text.trim().startsWith("//");

const afterVisibility = (text: string): string => {
  const trimmed = text.trim();
  if (!VISIBILITY.test(trimmed)) return trimmed;
  const rest = trimmed.slice(3).trimStart();
  return rest.startsWith("(") ? rest.slice(rest.indexOf(")") + 1).trimStart() : rest;
};

const isUseStart = (text: string): boolean => USE_KEYWORD.test(afterVisibility(text));

const useEnd = (lines: string[], start: number): number => {
  let end = start;
  while (end < lines.length - 1 && !(lines[end] ?? "").includes(";")) end += 1;
  return end;
};

const useText = (lines: string[]): string =>
  afterVisibility(lines.filter((text) => !isComment(text)).join("\n"))
    .slice(3)
    .replace(/\s+/g, "");

const toChunks = (lines: string[]): Chunk[] => {
  const chunks: Chunk[] = [];
  for (let index = 0; index < lines.length; index += 1) {
    const text = lines[index] ?? "";
    if (isComment(text)) continue;
    const isUse = isUseStart(text);
    const end = isUse ? useEnd(lines, index) : index;
    chunks.push({
      line: index + 1,
      text: isUse ? useText(lines.slice(index, end + 1)) : text,
      isUse,
    });
    index = end;
  }
  return chunks;
};

const groupEnd = (text: string, open: number): number => {
  let depth = 0;
  for (let at = open; at < text.length; at += 1) {
    if (text[at] === "{") depth += 1;
    if (text[at] === "}") depth -= 1;
    if (depth === 0) return at;
  }
  return text.length - 1;
};

const topLevelParts = (inner: string): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < inner.length; at += 1) {
    if (inner[at] === "{") depth += 1;
    if (inner[at] === "}") depth -= 1;
    if (inner[at] === "," && depth === 0) {
      parts.push(inner.slice(start, at));
      start = at + 1;
    }
  }
  return [...parts, inner.slice(start)];
};

const expandGroups = (text: string): string[] => {
  const open = text.indexOf("{");
  if (open === -1) return [text];
  const close = groupEnd(text, open);
  const prefix = text.slice(0, open);
  const suffix = text.slice(close + 1);
  return topLevelParts(text.slice(open + 1, close)).flatMap((part) =>
    expandGroups(`${prefix}${part}${suffix}`),
  );
};

const matchesPath = (path: string, name: string): boolean =>
  containsWord(path, name) || (CRATE_NAMES.has(name) && path.startsWith(name));

const matchesLine = (text: string, name: string): boolean => containsWord(text, name);

const forbiddenIn = (chunk: Chunk): string[] => {
  if (!chunk.isUse) return FORBIDDEN.filter((name) => matchesLine(chunk.text, name));
  const paths = expandGroups(chunk.text.replace(/;.*$/, ""));
  return FORBIDDEN.filter((name) => paths.some((path) => matchesPath(path, name)));
};

const fileViolations = (root: string, file: string): Violation[] =>
  toChunks(readFileSync(join(root, file), "utf8").split("\n")).flatMap((chunk) =>
    forbiddenIn(chunk).map((forbidden) => ({ file, line: chunk.line, forbidden })),
  );

export const scan = (root: string): Violation[] =>
  domainFiles(root).flatMap((file) => fileViolations(root, file));

if (import.meta.main) {
  const violations = scan(process.cwd());
  for (const { file, line, forbidden } of violations) {
    console.error(`rs-domain-purity: ${file}:${line} uses ${forbidden}`);
  }
  process.exit(violations.length === 0 ? 0 : 1);
}
