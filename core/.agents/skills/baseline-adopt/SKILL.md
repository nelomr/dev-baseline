---
name: baseline-adopt
description: Check this repository against the dev-baseline and bring it up to it. Use when the human asks to adopt, update to, or check against the baseline, or when `.baseline.json` is older than the dev-baseline version.
---

The dev-baseline is a separate local checkout; ask the human for its path when you do not know
it. It holds `baseline.json` (modules, files, checks) and its tools: `tools/check.ts` reports which rules this repository
fails, `tools/upgrade.ts` adopts or updates the baseline, `tools/skills.ts` installs the OpenSpec skills.

## 1. Diagnose

Run from this repository's root. Modules are read from `.baseline.json`, else detected from its files; correct them
with `--modules` when they are wrong:

```bash
node <dev-baseline>/tools/check.ts . --run --report
```

`--run` lets it download the pinned OpenSpec and compare the skills; without it that check is skipped.

The report lists each failing rule by severity (critical, required, recommended), with what is missing, why the rule
exists and how to meet it, and then what each agent really enforces. It is the input; do not judge the repository by
any other standard. Without a `.baseline.json` this is a first adoption: this skill can be read from the dev-baseline
checkout before the repository has it.

## 2. Plan the adoption as one change

Start with the preview of the upgrade, which writes nothing:

```bash
node <dev-baseline>/tools/upgrade.ts .
```

Show it to the human: they run it with `--write`, because it also writes files agents are denied editing. It creates
what is missing, updates what this repository never changed, and leaves the rest in `.baseline-upgrade.patch`. Merge
that patch by hand, hunk by hunk: keep what is specific to this project and any stricter limit, take the rest, then
ask the human to delete the patch. Name any new config for a tool this repository does not use, for the human to delete.
The tasks below are for what `check` still reports.

Adopting the baseline changes tooling, config and docs, not product behaviour, so it goes through
OpenSpec with the `baseline-lite` preset (proposal and tasks; not linked yet: the `spec-driven` schema). A repository
without OpenSpec gets the plan as a list in the chat instead, for the human to approve. One task per failing rule,
critical first, grouped by file. For each rule, the fix follows from its kind:

- `file-exists` / `file-equals`: the upgrade handles it; when this repository has its own version, ask which to keep.
- `core.openspec-config`: with the OpenSpec version of `baseline.json`, run `openspec preset add baseline
  baseline-lite <openspec.presets>`, then set `skillsScope: project`. Keep in `openspec/config.yaml` only what is
  specific to this project; the presets add the shared policy.
- `core.skill-*` and `core.openspec-drift`: move any project text added to an OpenSpec `SKILL.md` to
  `openspec/config.yaml` first, then ask the human to run
  `node <dev-baseline>/tools/skills.ts . --agents <claude,codex,antigravity>`: it rewrites those skills.
- `block`: copy the marked block from `src`; project text goes outside the markers. A repository with its rules in
  `CLAUDE.md` moves them to `AGENTS.md` under the matching headings and leaves `CLAUDE.md` importing it.
- `json-includes`: add the missing entries; never remove existing ones. Agent permissions, hooks and
  `scripts/agent-policy.json` are the human's to apply: give them the exact text.
- `text-includes`: add the missing text where it belongs (a CI step, a script).
- `task`: propose the command this repository already uses for that task, for the human to add to `tasks` in
  `.baseline.json`. The same goes for a guard script or a hook the repository has in another form: its own command
  (`tasks`) or path (`slots`) replaces the baseline's, if it does the same job.
- `core.risk-map`: propose the areas that hold calculation or security code as `critical`, with their paths, for the
  human to add to `risk` in `.baseline.json`.
- `limit`: tighten the value to the baseline's; a stricter one already passes.
- `max-lines`: move detail to an indexed doc and leave a one-line pointer.

Project-specific content (product, architecture, domain rules) stays: the baseline only adds what is
generic. A rule this repository has a recorded reason to break is a question to the human, never a
silent skip. If the human accepts the exception, propose a waiver for them to add to `.baseline.json`:
`{ "policy": "<check id>", "reason": "...", "owner": "human", "date": "YYYY-MM-DD", "review_by": "YYYY-MM-DD" }`,
with `review_by` at most 6 months after `date`.

## 3. Apply and close

Apply the tasks through the usual flow of `docs/process/orchestration.md`, then re-run the check until
it reports no failures. `.baseline.json` is the human's file (agents are denied editing it): give them the changes to
paste in its `tasks`, `slots`, `risk` and agreed waivers. Report the check output before and after.

Never weaken a gate to pass a check, never edit the dev-baseline from here, and never delete or
overwrite a file of this repository without the human's yes.
