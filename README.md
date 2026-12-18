# dev-baseline

A generic, reusable development baseline: the working agreement, Claude Code configuration, OpenSpec
spec-driven development (SDD), quality gates, git hooks and CI that every project of the owner starts
from. Two uses:

1. **Start a new repo** from it: `tools/init.ts` copies the files of the chosen profiles into a
   target directory and renders the templates.
2. **Check an existing repo** against it: `tools/check.ts` runs the deterministic rules of
   `baseline.json` against a target repo and reports what to modify or improve.

## Layout

```
baseline.json         manifest: profiles, files (src, dest, mode), settings fragments, checks
CLAUDE.md             working agreement for this repository
core/                 files every repo gets (paths mirror the target repo)
profiles/node-ts/     TypeScript gates: vite-plus lint limits, tsconfig, Stryker, package.json
profiles/rust/        Rust gates: clippy, rustfmt, cargo-deny, toolchain, cargo-mutants, scripts, skill
profiles/ci/          GitHub Actions workflow and knope release config
profiles/frontend/    impeccable design skill and the UX/a11y baseline
```

## What core contains

- `CLAUDE.md.tmpl`: the agent working agreement. Fixed sections 0 (Precedence), 5 (Quality gates),
  6 (TDD and mutation testing), 7 (Definition of done, git and CI), 8 (Scope discipline); sections 1 to 4
  (Product, Stack, Architecture, Security) are placeholders the project writes.
- `docs/process/orchestration.md` and `working-agreements.md`: how SDD work is delegated and the human's
  standing rules.
- `.claude/settings.json` (git safety, post-edit hook) and `.claude/hooks/quality-gate.sh`.
- `.agents/skills/` (OpenSpec skills) and `openspec/` (config template, `lite` schema, `specs/`).
- `.vite-hooks/` (pre-commit, commit-msg, pre-push), `.gitleaks.toml`, `commitlint.config.mjs`,
  `.editorconfig`, `.gitignore`.
- `scripts/` leak scan and the lint-suppression guard with its test.

## Profiles

| Profile    | Requires        | Adds                                                                 |
| ---------- | --------------- | -------------------------------------------------------------------- |
| `core`     | none            | everything above                                                     |
| `node-ts`  | core            | `.nvmrc`, tsconfig, lint limits, Stryker, `package.json`, TS gates   |
| `rust`     | core            | clippy/rustfmt/deny/toolchain/mutants, Rust scripts and tests, skill |
| `ci`       | core, node-ts   | `ci.yml` (changes, node, rust, leaks, release) and `knope.toml`      |
| `frontend` | core, node-ts   | `impeccable` skill, its settings fragment, UX/a11y gate lines        |

## Manifest

`baseline.json` holds, per profile: `requires`, `files` (`src`, `dest`, `mode`), `settingsFragment`
(a `.claude/settings.<profile>.json` merged into the target `.claude/settings.json` as the union of the
permission arrays, plus `env`), `gates` (a `gates.md` whose `<!-- GATES -->` block fills `{{GATES}}` and
whose `<!-- COMMANDS -->` block fills `{{COMMANDS}}`) and `checks`.

Check kinds: `file-exists`, `file-equals` (byte-equal to the baseline copy), `json-includes` (array at a
JSON pointer contains the values), `text-includes`, `max-lines`, `absent`. Every check carries a `why`.

## Usage

Requires Node 26 (scripts are `.ts`, run natively). No dependencies. Tests: `node --test tools/tests/`.

### init

```
node tools/init.ts <target-dir> --name <project-name> --profiles <p1,p2,...> [--context "<text>"]
```

1. Resolves profiles (`core` is always included; required profiles are added).
2. Plans everything first. If any destination already exists in the target, it prints the conflicts and
   exits 1 without writing anything. It never overwrites or deletes.
3. Copies `copy` files (keeping executable bits), renders `template` files (`PROJECT_NAME`,
   `PROJECT_CONTEXT`, `GATES`, `COMMANDS`; context defaults to a `TODO(human)` marker), merges the settings
   fragments into `.claude/settings.json`, creates the `.claude/skills/*` symlinks to `.agents/skills/*`
   and writes `.baseline.json` (baseline version and profiles).
4. Prints next steps: `git init`, `pnpm install`, fill the `TODO(human):` markers.

### check

```
node tools/check.ts <target-dir> [--profiles <p1,p2,...>]
```

Profiles come from `--profiles`, else the target's `.baseline.json`, else `core`. Runs the `checks` of the
resolved profiles and prints `PASS <id>` or `FAIL <id>: <detail> (why: <why>)`, then
`N passed, M failed (baseline <version>, target baseline <version or none>)`. Exits 1 if any check failed.
It never edits the target; an improvement is a proposal the human approves.

`package.json` scripts `init` and `check` run the same commands (`pnpm init` is reserved by pnpm, use
`pnpm run init`).

## Open points

Every `TODO(human):` marker in this repository is a decision the baseline does not settle: architecture
boundary rules in `vite.config.ts.tmpl`, project-specific clippy bans, CI build steps, knope versioned
files and GitHub owner.
