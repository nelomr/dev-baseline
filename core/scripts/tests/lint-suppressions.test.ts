import { describe, expect, it } from "vite-plus/test";

import { findSuppressions } from "../lint-suppressions/find.ts";
import type { Exception, SourceFile } from "../lint-suppressions/find.ts";

// Every keyword is built by concatenation so this file never contains a literal suppression or annotation.
const OXLINT = "oxlint" + "-disable";
const ESLINT = "eslint" + "-disable";
const RUST_ALLOW = "#[" + "allow(dead_code)]";
const RUST_INNER_ALLOW = "#![" + "allow(dead_code)]";
const RUST_EXPECT = "#[" + "expect(dead_code)]";
const RUST_INNER_EXPECT = "#![" + "expect(dead_code)]";
const STRYKER = "Stryker " + "disable";
const MUTANTS_SKIP = "#[" + "mutants::" + "skip]";

const TS_FILE = "packages/ui/src/blocks.ts";
const RS_FILE = "crates/core/engine/src/domain/rules.rs";

const file = (path: string, ...lines: string[]): SourceFile => ({
  path,
  text: lines.join("\n") + "\n",
});

const exception = (path: string, pattern: string): Exception => ({
  path,
  pattern,
  reason: "recorded by a human decision",
  date: "2026-12-18",
});

const SUPPRESSION_LINES: [string, string][] = [
  ["oxlint next-line", `// ${OXLINT}-next-line no-console`],
  ["eslint next-line", `// ${ESLINT}-next-line no-console`],
  ["oxlint same-line", `run(); // ${OXLINT}-line no-console`],
  ["eslint same-line", `run(); // ${ESLINT}-line no-console`],
  ["oxlint block", `/* ${OXLINT} no-console */`],
  ["eslint block", `/* ${ESLINT} no-console */`],
];

const RUST_LINES: [string, string][] = [
  ["outer allow", RUST_ALLOW],
  ["inner allow", RUST_INNER_ALLOW],
  ["outer expect", RUST_EXPECT],
  ["inner expect", RUST_INNER_EXPECT],
];

const SOURCE_EXTENSIONS = ["ts", "mts", "cts", "tsx", "js", "mjs", "cjs", "vue", "rs"];

describe("findSuppressions", () => {
  it.each(SUPPRESSION_LINES)("reports a source file with an %s comment", (_name, line) => {
    const files = [file(TS_FILE, "export const a = 1;", "", line, "export const b = 2;")];

    expect(findSuppressions(files, [])).toEqual([
      { path: TS_FILE, line: 3, text: line, kind: "suppression" },
    ]);
  });

  it("reports the trimmed text of an indented suppression", () => {
    const files = [file(TS_FILE, "function f() {", `    // ${OXLINT}-next-line no-console`)];

    expect(findSuppressions(files, [])).toEqual([
      { path: TS_FILE, line: 2, text: `// ${OXLINT}-next-line no-console`, kind: "suppression" },
    ]);
  });

  it.each(RUST_LINES)("reports a Rust file with an %s attribute", (_name, line) => {
    const files = [file(RS_FILE, "pub struct Rule;", "", line, "pub struct Other;")];

    expect(findSuppressions(files, [])).toEqual([
      { path: RS_FILE, line: 3, text: line, kind: "suppression" },
    ]);
  });

  it("ignores the same patterns in a non-source file", () => {
    const patterns = [`// ${OXLINT}-next-line no-console`, RUST_ALLOW, RUST_INNER_EXPECT];
    const files = [
      file("docs/x.md", ...patterns),
      file("CLAUDE.md", ...patterns),
      file("docs/x.ts.md", ...patterns),
      file("src/data.json", ...patterns),
    ];

    expect(findSuppressions(files, [])).toEqual([]);
  });

  it.each(SOURCE_EXTENSIONS)("scans a .%s file as source", (extension) => {
    const path = `src/sample.${extension}`;
    const line = `// ${OXLINT}-next-line no-console`;

    expect(findSuppressions([file(path, line)], [])).toEqual([
      { path, line: 1, text: line, kind: "suppression" },
    ]);
  });

  it("clears a suppression only with an exception of the same path whose pattern occurs in the line", () => {
    const cleared = `// ${OXLINT}-next-line no-console`;
    const kept = `// ${OXLINT}-next-line no-debugger`;
    const files = [file(TS_FILE, cleared, kept)];

    expect(findSuppressions(files, [exception(TS_FILE, "no-console")])).toEqual([
      { path: TS_FILE, line: 2, text: kept, kind: "suppression" },
    ]);
  });

  it("keeps a suppression when the exception is for another path", () => {
    const line = `// ${OXLINT}-next-line no-console`;
    const files = [file(TS_FILE, line)];

    expect(findSuppressions(files, [exception("packages/ui/src/other.ts", "no-console")])).toEqual([
      { path: TS_FILE, line: 1, text: line, kind: "suppression" },
    ]);
  });

  it("accepts a mutation annotation with a reason and flags one without", () => {
    const withReason = [
      file(TS_FILE, `// ${STRYKER} next-line ArrayDeclaration: the empty list is never read`),
      file(RS_FILE, `${MUTANTS_SKIP} // the loop bound is equivalent`),
    ];
    const strykerBare = `// ${STRYKER} next-line ArrayDeclaration`;
    const skipBare = MUTANTS_SKIP;
    const withoutReason = [
      file("packages/ui/src/bare.ts", "export const a = 1;", strykerBare),
      file("crates/core/engine/src/domain/bare.rs", "pub struct Rule;", skipBare),
    ];

    expect(findSuppressions(withReason, [])).toEqual([]);
    expect(findSuppressions(withoutReason, [])).toEqual([
      {
        path: "packages/ui/src/bare.ts",
        line: 2,
        text: strykerBare,
        kind: "annotation-without-reason",
      },
      {
        path: "crates/core/engine/src/domain/bare.rs",
        line: 2,
        text: skipBare,
        kind: "annotation-without-reason",
      },
    ]);
  });
});
