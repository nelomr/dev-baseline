// I/O: runs the pinned OpenSpec CLI through npx. The skills it writes depend on the user's global OpenSpec
// profile, so each run gets its own config folder and every machine gives the same result. npx starts there
// too, not in the target: a target's package.json or .npmrc must not decide what is downloaded or run.

import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export interface OpenspecRun {
  code: number | null;
  stdout: string;
  stderr: string;
}

export function runOpenspec(
  version: string,
  args: readonly string[],
  { config, cwd }: { config?: string; cwd?: string } = {},
): OpenspecRun {
  const home = mkdtempSync(join(tmpdir(), 'openspec-config-'));
  try {
    if (config !== undefined) {
      mkdirSync(join(home, 'openspec'));
      writeFileSync(join(home, 'openspec/config.json'), config);
    }
    const run = spawnSync('npx', ['--yes', `@fission-ai/openspec@${version}`, ...args], {
      cwd: cwd ?? home,
      encoding: 'utf8',
      env: { ...process.env, XDG_CONFIG_HOME: home, DO_NOT_TRACK: '1', npm_config_ignore_scripts: 'true' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    return { code: run.status, stdout: run.stdout ?? '', stderr: run.error?.message ?? run.stderr };
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
}
