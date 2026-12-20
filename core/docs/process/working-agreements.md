# Working agreements

Standing rules of the human, in force in every session of every repository started from this baseline.
Each rule is one line, followed by the reason. A rule changes only by a new human decision.

## Git and pushes

- **Rely on the pre-push leak hook; no clean-clone replay on each push.**
  Why: the hook scans every pushed commit with gitleaks, so a replay in a fresh clone repeats a check
  that already passed and only burns time.
- **Commit when verified work makes sense; push when it is safe, verified and leak-free; never amend or force.**
  Why: small verified commits keep history reviewable, and rewritten history breaks the records that
  point at commits.
- **`git stash` is forbidden; only git that deletes or discards needs the human's permission, each time.**
  Why: a stash hides work outside the tree where no record or review sees it, while deleting or
  discarding is the only git action that cannot be undone.
- **Commit messages name every functionality the commit carries, not just the last one.**
  Why: the log is the changelog source and a reader must find a behavior without opening the diff.

## Planning and order

- **Order work by dependencies toward the final result, never by time estimates.**
  Why: estimates are guesses, while a dependency order avoids rework and always converges.
- **A review budget of about 400 lines per task group is a guide, not a limit; exceed it without asking or recording.**
  Why: splitting a coherent group to hit a number costs more review effort than the extra lines.
- **Tick `tasks.md` as soon as a task is verified; never leave closed tasks unticked.**
  Why: the checklist is the resume point of the next session and must match the tree.

## Checks and evidence

- **Never re-run a passed check or suite on an unchanged tree; quote the prior output.**
  Why: a repeated run proves nothing new and costs minutes (see "No duplicate checks" in `orchestration.md`).
- **Check every recommendation against real data, official documentation and code; flag estimates as estimates.**
  Why: an unchecked recommendation is an opinion, and the human decides on evidence.
- **Every proposal passes the proposal check of `orchestration.md` (code, official docs, standards, scalable, maintainable, secure, no over-engineering); a past decision, the human's included, yields to a simpler option that is as secure and maintainable, recorded with its reason (human decision 2026-12-20).**
  Why: a recommendation that skipped one of those checks is how a wrong option reaches the human, and a decision kept only because it was taken first blocks a better one.

## Models and delegation

- **Use the Fable model only when the human names it; research caps at Opus with high effort.**
  Why: Fable is the costliest tier and is reserved for audits the human asks for.

## Product quality

- **UX/a11y baseline: every expected desktop feature exists on each target OS; accessibility is done wherever it is quick or cheap.**
  Why: a feature missing on one OS reads as a bug to its users, and cheap accessibility gains reach more people at almost no cost.
