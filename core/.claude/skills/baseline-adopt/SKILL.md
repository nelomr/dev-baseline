---
name: baseline-adopt
description: Check this repository against the dev-baseline and bring it up to it. Use when the human asks to adopt, update to, or check against the baseline, or when `.baseline.json` is older than the dev-baseline version.
---

The dev-baseline is a separate local checkout (default `~/proyectos/dev-baseline`; if it is not there,
ask the human for the path). It holds `baseline.json` (profiles, files, checks) and two tools:
`tools/check.ts` reports which rules this repository fails, `tools/init.ts` starts new repositories.

## 1. Diagnose

Run from this repository's root, with the profiles the repository uses (or none: they are read from
`.baseline.json`, else `core`):

```bash
node <dev-baseline>/tools/check.ts . --profiles <p1,p2>
```

Each `FAIL` line names the rule, what is missing and why the rule exists. The report is the input; do
not judge the repository by any other standard.

## 2. Plan the adoption as one change

Adopting the baseline changes tooling, config and docs, not product behaviour, so it goes through
OpenSpec with the `lite` schema (proposal and tasks). One task per failing rule, grouped by file. For
each rule, the fix follows from its kind:

- `file-exists` / `file-equals` on a copy-mode file: copy the baseline file (`src` in `baseline.json`)
  as is. If this repository has its own version, show the diff and ask which to keep.
- `json-includes` on `.claude/settings.json`: add the missing entries; never remove existing ones.
- `text-includes`: add the missing text where it belongs (a CLAUDE.md section, a CI step, a script).
- `max-lines`: move detail to an indexed doc and leave a one-line pointer.

Project-specific content (product, architecture, domain rules) stays: the baseline only adds what is
generic. A rule this repository has a recorded reason to break is a question to the human, never a
silent skip.

## 3. Apply and close

Apply the tasks through the usual flow of `docs/process/orchestration.md`, then re-run the check until
it reports no failures, and write `.baseline.json` with the dev-baseline `version` and the profiles
used. Report the check output before and after.

Never weaken a gate to pass a check, never edit the dev-baseline from here, and never delete or
overwrite a file of this repository without the human's yes.
