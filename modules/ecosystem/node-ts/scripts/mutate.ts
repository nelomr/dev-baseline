#!/usr/bin/env node
// Runs StrykerJS on one area of the risk map in `.baseline.json`: `pnpm mutate <area>`. A surviving mutant fails a
// critical area and is only reported in a standard one.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const name = process.argv[2] ?? "";
const areas = entriesOf(entriesOf(entriesOf(readBaseline()).get("risk")).get("areas"));
const area = entriesOf(areas.get(name));
const paths = area.get("paths");
if (!Array.isArray(paths)) {
  stop(`unknown area "${name}". Known areas: ${[...areas.keys()].join(", ")}`);
}
if (area.get("tier") === "low") stop(`"${name}" is a low-risk area: it needs no mutation run.`);

const stryker = fileURLToPath(new URL("../node_modules/.bin/stryker", import.meta.url));
const run = spawnSync(stryker, ["run", "--mutate", paths.join(",")], {
  stdio: "inherit",
  env: { ...process.env, MUTATION_REPORT_ONLY: area.get("tier") === "standard" ? "1" : "" },
});
process.exit(run.status ?? 1);

function readBaseline(): unknown {
  return JSON.parse(readFileSync(new URL("../.baseline.json", import.meta.url), "utf8"));
}

function entriesOf(value: unknown): Map<string, unknown> {
  return new Map(typeof value === "object" && value !== null ? Object.entries(value) : []);
}

function stop(message: string): never {
  console.error(`mutate: ${message}`);
  process.exit(2);
}
