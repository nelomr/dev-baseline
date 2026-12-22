#!/usr/bin/env node
// Runs StrykerJS on one area: `pnpm mutate <area>`. Areas live in scripts/mutate/areas.ts.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

import { AREAS } from "./mutate/areas.ts";

const name = process.argv[2] ?? "";
const area = AREAS[name];
if (area === undefined) {
  console.error(`mutate: unknown area "${name}". Known areas: ${Object.keys(AREAS).join(", ")}`);
  process.exit(2);
}
const stryker = fileURLToPath(new URL("../node_modules/.bin/stryker", import.meta.url));
const run = spawnSync(stryker, ["run", "--mutate", area.mutate.join(",")], { stdio: "inherit" });
process.exit(run.status ?? 1);
