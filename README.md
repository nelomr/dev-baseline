<div align="center">

<img src=".github/assets/banner.svg" alt="dev-baseline: one engineering baseline for every repository" width="100%">

<h1>dev-baseline</h1>

<p>Quality gates, agent guard rails, spec-driven development and CI for every repository, applied by one command and verified by another.</p>

[![Release](https://img.shields.io/github/v/release/nelomr/dev-baseline?style=flat-square&logo=github&label=version)](https://github.com/nelomr/dev-baseline/releases/latest)
[![CI](https://img.shields.io/github/actions/workflow/status/nelomr/dev-baseline/ci.yml?branch=main&style=flat-square&label=CI)](https://github.com/nelomr/dev-baseline/actions/workflows/ci.yml)
[![Licence](https://img.shields.io/badge/licence-MIT-blue?style=flat-square)](LICENSE)
![Node](https://img.shields.io/badge/node-%3E%3D26-5fa04e?style=flat-square)
![Dependencies](https://img.shields.io/badge/dependencies-0-15803d?style=flat-square)
![Claude Code](https://img.shields.io/badge/Claude%20Code-ready-d97757?style=flat-square)
[![OpenSpec](https://img.shields.io/badge/OpenSpec-SDD-15803d?style=flat-square)](https://github.com/Fission-AI/OpenSpec)
![Conventional Commits](https://img.shields.io/badge/Conventional%20Commits-1.0.0-fe5196?style=flat-square)
![Last commit](https://img.shields.io/github/last-commit/nelomr/dev-baseline?style=flat-square)

[What it solves](#what-it-solves) | [Quick start](#quick-start) | [Profiles](#profiles) | [Checking a repo](#checking-a-repo) | [Waivers](#waivers) | [How it works](#how-it-works) | [Development](#development) | [Status](#status) | [Licence](#licence)

</div>

> [!IMPORTANT]
> Versions are 0.x: check ids, profiles and file layout may change in a minor release. Today the agent
> configuration targets Claude Code and most of the tooling is Node-based. See [Status](#status).

## What it solves

Rules written once in a document drift apart in every repository, and coding agents weaken whatever nothing
enforces. dev-baseline keeps the rules in one place, as files and as deterministic checks.

- **Two commands, no lock-in.** `init` starts a repository from the baseline; `check` tells an existing one
  what it is missing and why. Neither overwrites or deletes anything.
- **Gates that only tighten.** Limits have a direction: a repository stricter than the baseline passes, a
  looser one fails.
- **Guard rails for agents.** Destructive git needs the human's approval, `git stash` is denied, and agents
  are denied editing their own permissions, hooks and approved exceptions.
- **Exceptions on the record.** A rule a project cannot meet gets a waiver with a reason and an expiry date,
  not a silent skip.
- **Spec-driven development.** [OpenSpec](https://github.com/Fission-AI/OpenSpec) skills, a `lite` schema for
  changes without new behaviour, and a written delegation process.
- **Secrets stay out.** Gitleaks runs before each commit, before each push and in CI.

## Quick start

Requires Node 26 or later: the tools are TypeScript, run natively, with no dependencies to install.

```bash
git clone https://github.com/nelomr/dev-baseline.git
cd dev-baseline
```

Start a new repository:

```bash
node tools/init.ts ../my-app --name my-app --profiles node-ts,ci --context "What the project is"
```

Or check one you already have:

```bash
node tools/check.ts ../my-app --profiles node-ts,ci
```

`init` plans everything first. If any destination already exists it lists the conflicts and writes nothing.
Afterwards, fill in the `TODO(human)` markers it leaves: they are decisions only the project can make.

## Profiles

`core` is always included, and each profile brings in the ones it requires.

| Profile    | Requires  | What it adds                                                                                         |
| ---------- | --------- | ---------------------------------------------------------------------------------------------------- |
| `core`     | none      | Working agreement, agent permissions and post-edit hook, OpenSpec, git hooks, leak and suppression guards |
| `node-ts`  | `core`    | Strict TypeScript config, complexity and size limits, security lint rules, Stryker mutation testing   |
| `rust`     | `core`    | Clippy, rustfmt, cargo-deny, cargo-mutants, domain purity and file size guards, a conventions skill   |
| `ci`       | `node-ts` | GitHub Actions workflow with path-aware jobs, leak scan and version PRs through Knope                 |
| `frontend` | `node-ts` | A pinned design skill and a UX and accessibility baseline                                             |

<details>
<summary><b>What the generated repository contains</b></summary>
<br />

| Path                                | Purpose                                                                    |
| ----------------------------------- | -------------------------------------------------------------------------- |
| `CLAUDE.md`                         | The working agreement agents read first; project sections are left to fill |
| `.claude/settings.json`             | Permissions and the post-edit hook, merged from the chosen profiles        |
| `.claude/hooks/quality-gate.sh`     | Lints each file an agent edits and returns the findings to it              |
| `.agents/skills/`                   | OpenSpec skills, linked from `.claude/skills/`                             |
| `openspec/`                         | OpenSpec config, the `lite` schema and the main specs folder               |
| `docs/process/`                     | How work is delegated, and the standing working rules                      |
| `scripts/`                          | Leak scan and lint-suppression guard                                       |
| `.vite-hooks/`                      | `pre-commit`, `commit-msg` and `pre-push` hooks                            |
| `.baseline.json`                    | The baseline version, the profiles in use and the waivers                  |

</details>

## Checking a repo

`check` only reads the target. Profiles come from `--profiles`, else from its `.baseline.json`, else `core`.
An excerpt from a repository with a 500-line limit, a loosened parameter limit and its own release tool:

```text
PASS node-ts.lint-limits.max-lines
FAIL node-ts.lint-limits.max-params: vite.config.ts has 7, max 5 (why: Size and complexity limits are never weakened.)
WAIVED ci.knope: releases use changesets
53 passed, 1 failed, 2 waived, 0 skipped (baseline 0.2.0, target baseline 0.2.0)
```

| Result   | Meaning                                                              | Exit code |
| -------- | -------------------------------------------------------------------- | --------- |
| `PASS`   | The rule is met, or the repository is stricter                       | 0         |
| `SKIP`   | The rule does not apply, such as a Node rule without `package.json`  | 0         |
| `WAIVED` | The rule fails and a human accepted it for a limited time            | 0         |
| `FAIL`   | The rule is not met, with what is missing and why it exists          | 1         |

## Waivers

Waivers live in the target's `.baseline.json`. Only a human writes them: the generated Claude Code settings
deny agents editing that file.

```json
"waivers": [
  {
    "policy": "ci.knope",
    "reason": "releases use changesets",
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
    M["baseline.json<br/>profiles, files, checks"] --> I["init"]
    M --> C["check"]
    F["core/ and profiles/"] --> I
    I -->|"copies and renders"| R["Target repository"]
    R -->|"read only"| C
    C --> O["PASS, SKIP, WAIVED, FAIL"]
    H["Human"] -->|"waivers"| R
```

[`baseline.json`](baseline.json) is the manifest. Each profile lists its `requires`, its `files` (`copy` or
`template`), an optional settings fragment, its gate text and its `checks`.

| Check kind      | Passes when                                                              |
| --------------- | ------------------------------------------------------------------------ |
| `file-exists`   | The file exists                                                          |
| `file-equals`   | The file is byte-equal to the baseline copy                              |
| `text-includes` | The file contains every listed text                                      |
| `json-includes` | The array at a JSON pointer contains every listed value                  |
| `max-lines`     | The file has at most that many lines                                     |
| `limit`         | The first number matched by `extract` is within `max` or `min`           |
| `absent`        | The file does not exist                                                  |

Every check says `why` it exists. Any of them can add `applies: { "exists": "<file>" }` to run only where that
file is present.

## Repository layout

```text
baseline.json      the manifest
core/              files every repository gets; paths mirror the target
profiles/          the same, per profile
tools/             init and check; pure logic in tools/lib, unit tests in tools/tests
fixtures/          end-to-end tests that run both tools on throwaway repositories
```

## Development

```bash
node --test tools/tests/ fixtures/
```

A change to a file under `core/` or `profiles/` updates its entry and checks in `baseline.json` in the same
change. [CLAUDE.md](CLAUDE.md) holds the rules for working on this repository.

**Releases.** `version` in `baseline.json` is the only version. Raise it in the change you want to release:
once `main` is green, CI tags that commit as `v<version>` and publishes the GitHub Release.

## Status

| Area                                              | State     |
| ------------------------------------------------- | --------- |
| `init` and `check` for Node and Rust repositories | Available |
| Directional limits, applicability and waivers     | Available |
| Claude Code configuration                         | Available |
| Codex and Antigravity, from a single `AGENTS.md`  | Planned   |
| Core without Node tooling                         | Planned   |
| Upgrading a repository to a newer baseline        | Planned   |

## Licence

[MIT](LICENSE) © 2026 nelomr. The bundled OpenSpec and Impeccable skills keep their own licences: see
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
