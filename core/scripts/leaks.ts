#!/usr/bin/env node
// Leak scan of the uncommitted work, with the same config as the pre-commit hook and CI: the staged
// diff, the unstaged diff and every untracked file. Agents never stage, so `--staged` alone (the
// hook) only sees their work at commit time; this script lets them catch leaks before handing it over.
import { spawnSync, type SpawnSyncReturns } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../", import.meta.url));
const common = ["--redact", "--no-banner", "--config", ".gitleaks.toml"];
const gitleaks = (args: string[]): SpawnSyncReturns<Buffer> =>
  spawnSync("gitleaks", args, { stdio: "inherit", cwd: root });

const check = gitleaks(["version"]);
if (check.error || check.status !== 0) {
  console.error(
    "leaks: gitleaks is not installed. gitleaks 8.30.1 is required (brew install gitleaks).",
  );
  process.exit(1);
}

const untracked = spawnSync("git", ["ls-files", "--others", "--exclude-standard"], {
  cwd: root,
  encoding: "utf8",
})
  .stdout.split("\n")
  .filter(Boolean);

const scans = [
  ["git", "--pre-commit", "--staged", ...common],
  ["git", "--pre-commit", ...common],
  ...untracked.map((f) => ["dir", f, ...common]),
];
const failed = scans.filter((args) => gitleaks(args).status !== 0).length;
process.exit(failed === 0 ? 0 : 1);
