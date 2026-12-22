/// <reference types="node" />
// StrykerJS base config (AGENTS.md, "TDD and mutation testing"): run by area with `pnpm mutate <area>`.
import { env } from "node:process";

// Zero surviving mutants (docs/process/orchestration.md, "Mutation runs"); approved equivalents are annotated in the
// source with `// Stryker disable next-line <mutator>: <reason>`. scripts/mutate.ts asks for a report only in areas of
// standard risk.
const thresholds = { high: 100, low: 100, break: 100 };
const reportOnly = env["MUTATION_REPORT_ONLY"] === "1";

/** @type {import('@stryker-mutator/api/core').PartialStrykerOptions} */
export default {
  testRunner: "vitest",
  // Explicit: Stryker's default plugin glob does not find the runner in pnpm's node_modules layout.
  plugins: ["@stryker-mutator/vitest-runner"],
  incremental: true,
  reporters: ["clear-text", "html", "json"],
  // Skill folders are symlinks (OpenSpec); the sandbox does not need them.
  ignorePatterns: [".claude", ".agents", "openspec", "reports"],
  // TypeScript 7 has no JS API: point at a missing tsconfig so Stryker skips its tsconfig rewrite.
  tsconfigFile: "tsconfig.none.json",
  concurrency: 4,
  thresholds: reportOnly ? { ...thresholds, break: null } : thresholds,
};
