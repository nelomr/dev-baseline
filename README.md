<div align="center">

<img src=".github/assets/banner.svg" alt="dev-baseline: one engineering baseline for every repository" width="100%">

<h1>dev-baseline</h1>

<p>Quality gates, agent guard rails, spec-driven development and CI for every repository, applied by one command and verified by another.</p>

[![Release](https://img.shields.io/github/v/release/nelomr/dev-baseline?style=flat-square&logo=github&label=version)](https://github.com/nelomr/dev-baseline/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/nelomr/dev-baseline/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/nelomr/dev-baseline/actions/workflows/ci.yml)
[![Licence](https://img.shields.io/badge/licence-MIT-blue?style=flat-square)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D26-5fa04e?style=flat-square)
![Dependencies](https://img.shields.io/badge/dependencies-0-15803d?style=flat-square)
![Agents](https://img.shields.io/badge/agents-Claude%20Code%20%7C%20Codex%20%7C%20Antigravity-d97757?style=flat-square)
[![OpenSpec](https://img.shields.io/badge/OpenSpec-SDD-15803d?style=flat-square)](https://github.com/Fission-AI/OpenSpec)
![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-fe5196?style=flat-square)
![Last commit](https://img.shields.io/github/last-commit/nelomr/dev-baseline?style=flat-square)

[What it solves](#what-it-solves) | [Quick start](#quick-start) | [Modules](#modules) | [Agents](#agents) | [Checking a repo](#checking-a-repo) | [OpenSpec](#openspec) | [Risk map](#risk-map) | [Upgrading](#upgrading-and-adopting) | [Waivers](#waivers) | [How it works](#how-it-works) | [Development](#development) | [Status](#status) | [Licence](#licence)

</div>

> [!IMPORTANT]
> Versions are 0.x: check ids, modules and file layout may change in a minor release. See [Status](#status).

## What it solves

Rules written once in a document drift apart in every repository, and coding agents weaken whatever nothing
enforces. dev-baseline keeps the rules in one place, as files and as deterministic checks.

- **Three commands, no lock-in.** `init` starts a repository from the baseline, `check` tells any repository what it
  is missing and why, and `upgrade` adopts it or moves it to a new version. None overwrites the project's changes.
- **Gates that only tighten.** Limits have a direction: a repository stricter than the baseline passes, a
  looser one fails.
- **Guard rails for agents.** One policy for Claude Code, Codex and Antigravity: destructive git needs the human,
  `git stash` is denied, and agents cannot edit their own permissions, hooks and approved exceptions.
- **Exceptions on the record.** A rule a project cannot meet gets a waiver with a reason and an expiry date,
  not a silent skip.
- **Spec-driven development.** [OpenSpec](https://github.com/Fission-AI/OpenSpec) with a shared policy, a
  `lite` flow for changes without new behaviour, and a written delegation process.
- **Secrets stay out.** Gitleaks runs before each commit, before each push and in CI.

## Quick start

The tools need Node 26 or later: they are TypeScript, run natively, with no dependencies to install. The
repositories they create need `git`, `jq` and [gitleaks](https://github.com/gitleaks/gitleaks#installing), plus
their own toolchain: a Rust repository needs no Node.

```bash
git clone https://github.com/nelomr/dev-baseline.git
cd dev-baseline
```

Start a new repository:

```bash
node tools/init.ts ../my-app --name my-app --modules node-ts,github,knope --context "What the project is"
```

Then install its OpenSpec skills:

```bash
node tools/skills.ts ../my-app
```

Or check a repository you already have:

```bash
node tools/check.ts ../my-app --report
```

and [adopt the baseline](#upgrading-and-adopting) in it with `upgrade`.

`init` plans everything first. If any destination already exists it lists the conflicts and writes nothing.
Afterwards it prints the next steps: turn the git hooks on, install the skills, and fill in the `TODO(human)`
markers, which are decisions only the project can make. A new Node repository has no test yet, so `vp test`
fails until the first one.

## Modules

`core` is always included, and each module brings in the ones it requires.

| Module       | Kind      | What it adds                                                                                       |
| ------------ | --------- | -------------------------------------------------------------------------------------------------- |
| `core`       |           | Working agreement, agent policy, OpenSpec, git hooks, leak and suppression guards                   |
| `claude`, `codex`, `antigravity` | Agent | The instructions, permissions and hooks of each agent; all three unless you name some |
| `node-ts`    | Ecosystem | Strict TypeScript config, complexity and size limits, security lint rules, Stryker mutation testing |
| `rust`       | Ecosystem | Clippy, rustfmt, cargo-deny, cargo-mutants, domain purity and file size guards, a conventions skill |
| `github`     | CI        | One GitHub Actions workflow with a job per ecosystem, plus the guards, which never skip            |
| `knope`      | Release   | Version PR, tags and GitHub Releases with Knope; needs an ecosystem                                 |
| `changesets` | Release   | The same with Changesets; requires `node-ts`                                                       |
| `frontend`   | Frontend  | A pinned design skill, numbered interface rules and a UX and accessibility baseline; requires `node-ts` |
| `owner`      | Owner     | The author's personal rules (replies in Spanish, delegation, who commits); fork it for yours        |

Pick any ecosystems and at most one release module. With two ecosystems the workflow also decides which jobs the
changed paths need, and runs them all when a file belongs to none; with one, everything always runs.

<details>
<summary><b>What the generated repository contains</b></summary>
<br />

| Path                                | Purpose                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `AGENTS.md`                         | The working agreement every agent reads; project sections are left to fill |
| `CLAUDE.md`, `.claude/`             | Claude Code: imports `AGENTS.md`; permissions, hooks and links to the skills |
| `.codex/`                           | Codex: command rules and hooks                                             |
| `.agents/hooks.json`, `.agents/hooks/` | Antigravity: hooks                                                      |
| `.agents/skills/`                   | OpenSpec skills, once `tools/skills.ts` installs them, and the adoption skill |
| `scripts/agent-policy.json`         | Commands agents may not run or must ask for, and files they may not edit   |
| `openspec/`                         | OpenSpec config, linked to the shared presets, and the main specs folder   |
| `docs/process/`                     | How work is planned, delegated and reviewed                                |
| `scripts/`                          | Post-edit check, leak scan and lint-suppression guard, in shell            |
| `.githooks/`                        | `pre-commit`, `commit-msg` and `pre-push` hooks                            |
| `.baseline.json`                    | The baseline version, the modules in use, the tasks, slots, risk map and waivers |
| `.baseline.lock.json`               | What the baseline wrote, for upgrades                                      |

</details>

## Agents

The rules are written once, in `AGENTS.md` and `scripts/agent-policy.json`, and each agent gets them in its own
format. What an agent really enforces differs, and `check --report` prints it for the agents of the repository:

| Policy                             | Claude Code                    | Codex                          | Antigravity         | Backstop            |
| ---------------------------------- | ------------------------------ | ------------------------------ | ------------------- | ------------------- |
| Forbidden and destructive commands | Permissions and hook           | Rules and hook[^codex]         | Hook                | None                |
| Files agents may not edit          | Permissions                    | Hook                           | Hook                | CI, CODEOWNERS      |
| Check after each edit              | Hook                           | Hook                           | Hook                | Git hooks, CI       |
| Working agreement                  | Read                           | Read                           | Read                | Review              |

[^codex]: Codex hooks cannot ask, so destructive git that its rules cannot express is denied, for the human to run.

Codex and the Antigravity app load a repository's hooks only after you trust the folder. No hook stops an agent that
edits a file through an arbitrary shell command: CI repeats the check on every run for that reason. The hooks are
tested with the inputs each agent documents, not inside Codex or Antigravity themselves.

## Checking a repo

`check` only reads the target. Modules come from `--modules`, else from its `.baseline.json`, else they are detected
from its files. `--report` prints the same result as Markdown: failures by severity, each with its fix.
An excerpt from a repository with a 500-line limit, a loosened parameter limit and a waiver:

```text
PASS node-ts.lint-limits.max-lines
FAIL node-ts.lint-limits.max-params: vite.config.ts has 7, max 5 (why: Size and complexity limits are never weakened.)
WAIVED node-ts.stryker: no mutation testing until the first release
53 passed, 1 failed, 1 waived, 1 skipped (baseline 0.9.0, target baseline 0.9.0)
```

| Result   | Meaning                                                              | Exit code |
| -------- | -------------------------------------------------------------------- | --------- |
| `PASS`   | The rule is met, or the repository is stricter                       | 0         |
| `SKIP`   | The rule does not apply, or needs `--run`                            | 0         |
| `WAIVED` | The rule fails and a human accepted it for a limited time            | 0         |
| `FAIL`   | The rule is not met, with what is missing and why it exists          | 1         |

Add `--run` to also compare the OpenSpec skills with what the pinned OpenSpec version would write. It
downloads that version with `npx` and does a dry run; it never runs code from the target.

## OpenSpec

The baseline does not copy OpenSpec's skills: OpenSpec owns them, and `tools/skills.ts` installs them with a
pinned version, the same on every machine. The shared policy lives in [`presets/`](presets) and
[`schemas/`](schemas), and each repository links it at a commit from its `openspec/config.yaml`:

| Preset          | For                                                                          |
| --------------- | ---------------------------------------------------------------------------- |
| `baseline`      | The default: proposal, specs, design and tasks                               |
| `baseline-lite` | Changes without new behaviour: `openspec new change <name> --preset baseline-lite` |

A project adds its own `context`, `rules` and `operations` in the same file, never in a `SKILL.md`.
`openspec preset update` moves the link to the latest policy and shows what changed. OpenSpec downloads the
presets from GitHub the first time a machine uses each commit, and stops if it cannot.

## Tasks and slots

`.baseline.json` maps neutral task names to the project's commands, and its git hooks to their paths. `init` fills
it from the chosen modules, and the rules name tasks, never tools.

```json
"tasks": { "check": "pnpm exec vp check", "test": "pnpm exec vp test", "leaks": "pnpm leaks" },
"slots": { "hooks.pre-commit": ".husky/pre-commit" }
```

A project that declares its own command for `leaks`, `suppressions` or `commit-message` does not need the
baseline's script: that check reports `SKIP` and names the command. While the baseline's command is declared, the
script must match. `check` never runs these commands.

`e2e` is an optional name for end-to-end tests: declare it if the project has them, and `upgrade` adds it to the commands
in `AGENTS.md`. The baseline installs no tool for it. Add the folder of those tests to `CODEOWNERS`, so that a change to
one needs your review.

## Risk map

`risk` in `.baseline.json` says how much rigor each part of the code needs. `init` writes it empty, for the human to
fill in:

```json
"risk": {
  "default": "standard",
  "areas": { "payments": { "tier": "critical", "paths": ["src/payments/**", "!src/payments/types.ts"] } }
}
```

| Tier       | Tests                                         | `mutate <area>`                       |
| ---------- | --------------------------------------------- | ------------------------------------- |
| `critical` | Written first, by another agent than the code | Fails on any surviving mutant         |
| `standard` | Written first                                 | Reports survivors                     |
| `low`      | After, when there is behaviour to guard       | Not run                               |

`check` fails when a path matches no file, or when there is a critical area and its mutation tooling is missing or
breaks below 100. With no critical area those checks report `SKIP`. Mutation runs are started by hand, not in CI.

## Upgrading and adopting

`upgrade` brings a repository to the version of this checkout. Without `--write` it only prints what it would do:

```bash
node tools/upgrade.ts ../my-app
```

Run it on the root of the git repository.

`.baseline.lock.json` holds the hash of what the baseline wrote, so it can tell whose change is whose:

| The file                                   | What happens                                                              |
| ------------------------------------------ | ------------------------------------------------------------------------- |
| Is as the baseline left it                 | Updated                                                                   |
| Was changed by the project                 | Left alone; if the baseline changed it too, its version goes to a patch   |
| Has baseline blocks (`AGENTS.md`)          | The same, block by block; the text outside them is kept                   |
| Is a list both extend (`.gitignore`, agent policy, Claude settings) | What is missing is added                         |
| Is the project's from the start (`package.json`, `openspec/config.yaml`) | Left alone                                  |
| Was deleted, left the baseline, is a symbolic link or is not UTF-8 text | Listed only                                                     |

The patch is `.baseline-upgrade.patch`: review it, take it whole with `git apply` or by parts, and delete it.

**A repository that never used the baseline** goes through the same command. Its modules are detected, or named with
`--modules`; what is missing is created, and nothing that exists is overwritten. Read the preview: it can add tool
configuration, such as `vite.config.ts`, that a project with other tools should delete afterwards. A repository adopted
before 0.8 has no lock and is treated the same way, so its outdated files are in the patch too.

### Changes by version

A waiver that names a removed or renamed check fails.

- **0.9**: rules for bug fixes, flaky tests, property tests and end-to-end tests. Run `upgrade`, then
  `openspec preset update` for the rule on limits in specs.
- **0.8.1**: more destructive git spellings ask first, and with two ecosystems a changed file that no CI job claims runs
  them all. Run `upgrade`.
- **0.8**: run `upgrade`; it writes the lock.
- **0.7**: take the new `stryker.config.mjs` and `scripts/mutate.ts`, add `risk` to `.baseline.json` and move the
  areas of `scripts/mutate/areas.ts` into it; that file is gone, and with it `node-ts.mutate-areas`. Rust's `mutate` task is now `sh scripts/rs-mutate.sh {area}`.
- **0.6**: `AGENTS.md` is the working agreement and `CLAUDE.md` only imports it: move the project's sections there. The
  baseline's text sits between `baseline:begin` and `baseline:end` markers. Skills live in `.agents/skills/`. The
  language, delegation and commit rules of the author moved to the `owner` module. `core.claude-md*` checks are now
  `core.agents-md*` and `claude.*`; `core.settings-*` and `core.quality-gate-hook` are `claude.*`;
  `core.working-agreements` is `owner.working-agreements`; `rust.settings-clippy-deny` is `rust.policy` and
  `frontend.settings-deny` is `frontend.policy`.
- **0.5**: `profiles` in `.baseline.json` is now `modules` (the old name is still read, and `ci` means `github` and
  `knope`). Add `tasks` and `slots`. `ci.*` checks are now `github.*` and `knope.*`; `ci.changes-job` is gone.
- **0.4**: git hooks moved from `.vite-hooks/` to `.githooks/`, and the guards in `scripts/` went from TypeScript to
  shell. Update the `prepare`, `leaks` and `suppressions` scripts of `package.json` and the CI steps.
  `core.commitlint` is `node-ts.commitlint`, `core.gitignore-node` is `node-ts.gitignore`, and
  `core.lint-suppressions-find` is gone.

## Waivers

Waivers live in the target's `.baseline.json`. Only a human writes them: agents are denied editing that file.

```json
"waivers": [
  {
    "policy": "node-ts.stryker",
    "reason": "no mutation testing until the first release",
    "owner": "human",
    "date": "2026-12-22",
    "review_by": "2027-06-22"
  }
]
```

`policy` is a check id. A waiver fails, and waives nothing, if a field is missing, the id is unknown, `owner`
is not `human`, `date` is in the future, or `review_by` has passed or is more than six months after `date`.

## How it works

```mermaid
flowchart LR
    M["baseline.json<br/>modules, files, checks"] --> I["init"]
    M --> C["check"]
    F["core/ and modules/"] --> I
    I -->|"copies and renders"| R["Target repository"]
    M --> U["upgrade"]
    U -->|"updates, or proposes a patch"| R
    R -->|"read only"| C
    C --> O["PASS, SKIP, WAIVED, FAIL"]
    H["Human"] -->|"waivers"| R
```

[`baseline.json`](baseline.json) is the manifest. Each module lists its `requires`, its `files` (`copy` or
`template`, and who owns it after: `own`), its part of the agent policy, its gate text, the files that reveal it (`detect`) and its `checks`.

| Check kind      | Passes when                                                              |
| --------------- | ------------------------------------------------------------------------ |
| `file-exists`   | The file exists                                                          |
| `file-equals`   | The file is byte-equal to the baseline copy                              |
| `text-includes` | The file contains every listed text                                      |
| `json-includes` | The array at a JSON pointer contains every listed value                  |
| `max-lines`, `max-bytes` | The file is at most that long                                   |
| `block`         | A marked block of a document is the baseline's                           |
| `limit`         | The first number matched by `extract` is within `max` or `min`           |
| `absent`        | The file does not exist                                                  |
| `task`          | `.baseline.json` declares a command for that task                        |
| `risk`          | The risk map is valid, or its critical areas are wired to `mutate`       |
| `openspec-drift` | OpenSpec has nothing to change in its skills (only with `--run`)        |

Every check says `why` it exists, and may set its `severity` and `fix`. Any of them can add `applies` to run only where a
file is present (`exists`) or the risk map has an area of a tier (`tier`).

## Repository layout

```text
baseline.json      the manifest
core/              files every repository gets; paths mirror the target
modules/           the same, per module, grouped by kind
presets/, schemas/ the shared OpenSpec policy, linked by commit; OpenSpec needs them at the root
tools/             init, check, upgrade and skills; pure logic in tools/lib, unit tests in tools/tests
fixtures/          end-to-end tests that run the tools on throwaway repositories
evals/             optional: runs an agent on small cases to see whether it follows the rules
```

## Development

```bash
node --test tools/tests/ fixtures/
```

The tests that install the real OpenSpec skills need the network and run apart:

```bash
npm run test:skills
```

**Evals (optional, they spend tokens).** The tests prove the code; an eval starts Claude Code on a throwaway repository
and grades what it did: whether it asks for a missing value, fixes a lint error instead of silencing it, and leaves a
protected file to the human. Nothing starts them for you. This prints the plan and the most it can cost:

```bash
npm run evals
```

Add `-- --run` to spend it, `--compare` to run each case without the baseline too, `--repetitions <n>` to repeat them,
and `--budget` and `--total` to change the limits in dollars, which follow the agent's own estimate. The agent can only
run the project's checks and read-only commands, and your own instructions and memory are left out. A few runs show
large differences only.

`init` links the presets at their last commit on `origin/main`, so it refuses to run while `presets/` or
`schemas/` have unpublished changes. `--presets <dir>` links a local folder instead.

A change to a file under `core/` or `modules/` updates its entry and checks in `baseline.json` in the same
change. [CLAUDE.md](CLAUDE.md) holds the rules for working on this repository.

**Releases.** `version` in `baseline.json` is the only version. Raise it in the change you want to release:
once `main` is green, CI tags that commit as `v<version>` and publishes the GitHub Release.

## Status

| Area                                              | State     |
| ------------------------------------------------- | --------- |
| `init` and `check` for Node and Rust repositories | Available |
| Directional limits, applicability and waivers     | Available |
| OpenSpec skills for Claude, Codex and Antigravity | Available |
| Claude Code, Codex and Antigravity from one policy | Available |
| Audit of any repository, with detection and report | Available |
| Rust repositories without Node                    | Available |
| CI and releases for any ecosystem                 | Available |
| Risk tiers per area                               | Available |
| Upgrading a repository, and adopting an existing one | Available |
| Python and Go ecosystems                          | On demand |

## Licence

[MIT](LICENSE) © 2026 nelomr. Third-party material keeps its own licence: see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
