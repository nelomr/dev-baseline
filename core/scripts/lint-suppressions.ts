#!/usr/bin/env node
// Thin adapter of the lint-suppression guard: gathers the files to scan (the arguments, else every
// tracked file) and the human-recorded exceptions, then lets `./lint-suppressions/find.ts` decide.
// Each finding is printed on stderr as `path:line: kind: text`; the exit code is 1 on any finding.
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { findSuppressions, type Exception, type SourceFile } from "./lint-suppressions/find.ts";

const root = fileURLToPath(new URL("../", import.meta.url));

const trackedPaths = (): string[] =>
  execFileSync("git", ["ls-files"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 })
    .split("\n")
    .filter(Boolean);

const repoPath = (argument: string): string =>
  relative(root, resolve(root, argument)).split("\\").join("/");

const isFile = (path: string): boolean =>
  statSync(resolve(root, path), { throwIfNoEntry: false })?.isFile() === true;

const readSource = (path: string): SourceFile[] =>
  isFile(path) ? [{ path, text: readFileSync(resolve(root, path), "utf8") }] : [];

const isException = (value: unknown): value is Exception =>
  typeof value === "object" &&
  value !== null &&
  ["path", "pattern", "reason", "date"].every((key) => typeof Reflect.get(value, key) === "string");

const readExceptions = (): Exception[] => {
  const parsed: unknown = JSON.parse(
    readFileSync(new URL("./lint-suppressions/exceptions.json", import.meta.url), "utf8"),
  );
  if (!Array.isArray(parsed) || !parsed.every(isException)) {
    throw new Error("lint-suppressions/exceptions.json must list {path, pattern, reason, date}");
  }
  return parsed;
};

const arguments_ = process.argv.slice(2);
const paths = arguments_.length > 0 ? arguments_.map(repoPath) : trackedPaths();
const findings = findSuppressions(paths.flatMap(readSource), readExceptions());
for (const { path, line, kind, text } of findings) {
  console.error(`${path}:${line}: ${kind}: ${text}`);
}
process.exit(findings.length === 0 ? 0 : 1);
