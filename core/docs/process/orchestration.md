# Orchestration

How SDD work runs in this repository. Read by the orchestrator (the main session); sub-agents get the
parts they need through their prompt.

## Roles

- **Orchestrator** (main session): plans, delegates, verifies reports (see "No duplicate checks"), asks the human and
  records the answers. It never writes SDD artifacts, tests or production code. Its own writes are the
  progress records below and process documents the human asks for.
- **Sub-agents** (when the agent has them; otherwise the main session runs each phase itself, one at a time): each runs exactly one phase with its skill.

| Phase                                                       | Skill                     |
| ----------------------------------------------------------- | ------------------------- |
| explore                                                     | `openspec-explore`        |
| propose (proposal, specs, design, tasks) or artifact rework | `openspec-propose`        |
| apply: tests-only writer, code-only writer                  | `openspec-apply-change`   |
| verify / review                                             | `openspec-verify-change`  |
| sync                                                        | `openspec-sync-specs`     |
| archive                                                     | `openspec-archive-change` |

## Proposal check

Before the orchestrator recommends, accepts or records any option (a gap answer, an artifact rework, a
design choice, a sub-agent's proposal), it answers each question below with evidence, in the proposal
itself:

1. **Code**: checked against the current code of every repository it touches (names, signatures, call
   sites, existing patterns)?
2. **Official docs**: checked against the official documentation of the languages, libraries and tools,
   at the pinned versions?
3. **Standards**: matches the relevant standards (RFCs, OWASP/CWE, platform and API guidelines) and the
   repository's own specs and docs?
4. **Scalable**: still holds when the counts grow (modules, verticals, files, platforms, users)?
5. **Maintainable**: follows the existing patterns and adds no surface that must be kept in sync?
6. **Secure**: opens no new way to leak, bypass or misuse a secret or a check; deny by default?
7. **No over-engineering**: builds nothing for a need no spec or decision names; it is the simplest
   option that passes 1-6?

An answer that is an estimate says so; a question that cannot be answered yet stops the proposal until
it can. Past decisions, the human's included, are not frozen: when the check finds a simpler option that
is as secure and maintainable, the orchestrator switches to it and records why in
`progress/decisions.md` (human decision 2026-12-20).

## Risk tiers

Each area of `risk` in `.baseline.json` has a tier; code outside every area has the default one. Only the human
changes the map. A task that touches several areas takes the strictest tier.

| Tier       | TDD                                           | Mutation                                                               | Review | Model tier |
| ---------- | --------------------------------------------- | ---------------------------------------------------------------------- | ------ | ---------- |
| `critical` | Red first, tests and code by different agents | 100 % on the code changed in each task, and on the area at group close | deep   | deep       |
| `standard` | Red first                                     | Reported, at group close                                               | normal | standard   |
| `low`      | A guard test after, when there is behavior    | None                                                                   | light  | light      |

## Model and effort per task

Every delegation sets a model tier and an effort from this table; the choice is recorded in
`progress/group-N.md`. The tier says how much reasoning the task needs, and the agent's own instructions name the
model of each tier. An agent that cannot choose a model per task ignores the tier.

| Task                                      | Tier     | Effort |
| ----------------------------------------- | -------- | ------ |
| Explore or search (read-only)             | standard | medium |
| Proposal, specs, design                   | deep     | high   |
| Docs, config, CI, tooling (single writer) | standard | medium |
| Mechanical edits (renames, formatting)    | light    | low    |
| Tests-only writer                         | standard | high   |
| Code-only writer                          | standard | medium |
| Tests or code in a critical area          | deep     | high   |
| Verify and group review                   | deep     | high   |

Escalation: a task that fails verification twice re-runs one step higher (medium to high, standard to deep).

## Delegation prompt

Every prompt contains:

1. Proof of reading: the first two tool calls are `cat -n .agents/skills/<skill>/SKILL.md` and
   `cat -n AGENTS.md`, each a standalone Bash call (never chained or piped); the report quotes two lines
   of each by number. The orchestrator checks both before reading the report; a missing call rejects it.
2. The change name, task ids, the files the agent may touch and the spec scenarios that are the contract.
3. The `docs/architecture/*` files the task needs, by name (never "read all").
4. The scope rules of AGENTS.md ("Scope discipline"), quoted, including stop-and-report on any gap.
5. For writers: run `sh scripts/leaks.sh` (and the gates the task touches) before reporting; never commit or push.
   Never `git stash`. No git that deletes or discards anything (`reset --hard`, `restore`, `checkout --`,
   `clean`, `rm`, deleting branches/tags…) without the human's explicit permission.
6. The report lists every decision not taken verbatim from the artifacts (expected: none).
7. For gap-review, explore and propose agents: every option they write passes the "Proposal check"
   above, with its evidence.
8. When the task touches anything a person sees and `.agents/skills/interface-rules/SKILL.md` exists:
   that skill too, read like the phase skill; writers and reviewers report rule by rule against captures,
   and the orchestrator checks the captures itself before accepting.

## Apply: gap review per group

The first step of every task group, before any apply agent runs: a read-only agent (explore row of the
model table) audits the whole group against the artifacts and the current repo, and lists every point an
apply agent would have to decide that the artifacts do not settle (values, paths, names, matching rules,
conflicts between tasks.md, design.md and the repo). The orchestrator asks the human each gap one at a
time, records the answers in `progress/decisions.md`, has the artifacts reworked (`openspec-propose`),
checks the rework diff against the recorded answers and starts the group. One audit per group, never a
second pass; a gap the rework agent itself reports is asked the same way. Apply agents execute; they
never choose.

## Apply: flow per task

Before each task group the orchestrator records in `progress/group-N.md` which flow each task gets:

- **TDD by role split** (below): tasks with behavior, security, calculation or persistent formats.
- **Single writer, no TDD**: documentation, skills, config, CI and tooling with no behavior. One agent
  writes; the orchestrator verifies with the gates and the task's own check (a command, a CI run, a
  rendered doc).

## Test value

Tests and mutation kills are judged by what they guard, not by how many there are. Every test asserts
an observable outcome that a spec scenario or a recorded decision names, and must fail if that outcome
breaks. Tests that duplicate another test's guard, assert implementation details, or exist only to raise
a count or coverage are not written. When reviewing a red or a group, the orchestrator rejects them.
Human decision 2026-12-14.

## TDD by role split

1. Tests-only agent (edits only test files) writes the scenario tests.
   If the module under test does not exist yet, the code-only agent first adds a stub that only exports
   the signature with a neutral return value, so that the red comes from an assertion and not from a
   missing import (AGENTS.md ("TDD and mutation testing")).
2. The orchestrator runs them, confirms red for the right reason (an assertion, not a missing import)
   and snapshots the hash of the test files.
3. Code-only agent (never edits test files) makes them green.
4. The orchestrator re-checks the test hash, runs the gates and, where AGENTS.md ("TDD and mutation testing") requires it,
   the mutation run.

### Property tests

In a critical area, the scenarios are joined by properties: what is true for any input, with the inputs generated.
Usual ones are a round trip (what is saved is read back), a limit (a total is never negative), idempotence (the same
webhook twice counts once) and agreement with a slower version known to be right.

- Write at least two that a trivial implementation cannot meet together: a total that is always zero is never negative.
- The agent proposes them and the human confirms that they hold. The library is the human's choice when the project has
  none.
- A failing input that was generated becomes a scenario test too.

### End-to-end tests

For a project that declares the `e2e` task: one command, on local services with their own data, that gives the same
result each time.

- The human approves the list of journeys and the expected result of each one before any is written. Start with those
  whose failure could not wait until the morning, and add the ways they go wrong.
- A journey uses the application as a person does: controls by their label, and a wait for what appears, never for a
  time. Each one creates the data it needs.
- Break the feature on purpose once to see the new journey fail.
- An approved journey is never changed to make it pass. When it fails, fix the code, or ask the human whether the
  journey is wrong.

### Mutation runs

- **What**: the critical areas of the risk map; tasks.md marks the tasks that touch them. Never for UI, thin adapters, table-generated output or tasks without TDD.
- **When**: once per marked task, after green and refactor, before the task is ticked. Scoped to what
  the task changed (the per-area or in-diff form of the mutation commands in AGENTS.md); a full-package
  run only at the group close if several tasks touched the same area.
- **Who**: the orchestrator runs it (in the background, no other heavy run at the same time).
- **Meaningful scope**: a mutation run targets logic that decides an outcome (validation, parsing,
  limits, amounts, signature and permission checks). Area globs and file
  filters list those files only, never wiring, type-only files, re-exports or
  constants tables; that is why assembly and behavior live in separate files. A killing test asserts
  an observable outcome named by a spec scenario, never an internal detail written only to kill a
  mutant.
- **Survivors**: Stryker breaks below 100 % and cargo-mutants fails on any missed mutant. The
  tests-only agent writes a test that kills each one; the orchestrator re-runs until none survives.
- **Equivalents** (a mutant that cannot change any observable outcome): recorded in
  `progress/group-N.md` with the reason and approved by the human; then annotated at the line
  (`// Stryker disable next-line <mutator>: <reason>`, `#[mutants::skip] // <reason>` in Rust). Never
  silenced in config or by narrowing the globs.

One writer at a time on the tree. A task that fails verification twice re-runs one effort level higher.

## No duplicate checks

A check (a gate, a full suite, a validation) that an agent ran and reported passing is not run again
while the tree it ran on is unchanged; the report must quote its command and output. Only a check that
was not run, failed, or covers files changed after it is run again, and only for those files when the
tool allows it. The orchestrator confirms the tree is unchanged with `git status` and `git diff`, which
cost nothing, and never re-runs a suite to double-check a passing report. Human decision 2026-12-14.

## Progress records

Kept in the change folder, written only by the orchestrator:

- `apply-progress.md` starts with **Resume for the next session**: at most 8 KB, rewritten in place at
  every step. It holds where the change stands, the next task, the human's standing conditions and
  pointers to records. A new session reads only this block before acting.
- `progress/decisions.md`: every human answer, verbatim with date, and where it was written into the
  artifacts.
- `progress/group-N.md`: per task group, the flow assessment, red and green evidence, mutation results,
  review findings and fixes.
- `progress/resume-history.md`: earlier Resume text, moved verbatim when the block passes 8 KB.

## Human questions

On any gap, conflict or decision not covered by the artifacts the orchestrator stops, asks the human one
question at a time, records the answer in `progress/decisions.md` and the artifacts, then resumes.

Standing approval (human decision 2026-12-14): a recommendation that improves on or matches what
exists or was already proposed is applied without asking, once it has been checked against the code
and/or the official documentation. It is recorded in `progress/decisions.md` with its evidence and
marked "standing approval". A recommendation that weakens a gate, changes scope or has no such
evidence is still a question.
