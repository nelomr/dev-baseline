# Impeccable (pinned, markdown only)

- Source: https://github.com/pbakaus/impeccable
- Commit: f62fb69834780a3794a15656a1121ed51e915c05
- Licence: Apache-2.0 (copy in `LICENSE`, taken from the repo root at that commit)
- Audit date: 2026-12-14 (human decision)
- Source path: the built skill `.claude/skills/impeccable/` of the upstream repo. `SKILL.md` reports
  version 4.13.8. `skill/SKILL.src.md` was NOT used: it is an unbuilt template (placeholders such as
  `{{scripts_path}}`, `allowed-tools` for the engine) and `skill/` has no `SKILL.md`.
- Files are byte-for-byte upstream copies. Never edit them.

## Copied (40 upstream files + LICENSE + this file)

- `SKILL.md`
- `reference/`: adapt, animate, audit, bolder, clarify, colorize, component-review, craft-floor, craft,
  critique-rubric, critique, delight, distill, document, extract, harden, init, layout, mode-operate,
  mode-persuade, mode-read, new-work-world, new-work, onboard, operate, optimize, overdrive, polish,
  quieter, region-map, routing, shape, typeset, visualize (all `.md`)
- `reference/degraded/`: asset-producer, documenter, finish-reviewer, manual-edit-applier,
  motion-reviewer (inline replacements for the excluded subagents)

## Excluded

- hooks.md, live.md, live-setup.md, doctor.md, generate.md, new-work-comp.md: drive the engine, network,
  hooks or settings.
- ios.md, android.md, adapt.native.md, audit.native.md: native platforms, out of scope.
- `scripts/` (engine, launcher, JS, binaries), `.claude/agents`, any non-markdown file, plugin, hooks, MCP.

## Project rule

Markdown only. The launcher/engine is absent and must never be fetched or substituted (no
`npx impeccable`, no curl or wget of its binary). Commands that need the engine (context, concept-seed,
detect, live, generate, shot, doctor, hooks, pin, font-fetch) are unavailable, so the agent follows the
skill's "Launcher unavailable" path. Light theme only. Target WCAG 2.2 AA. Updating requires a new audit
and a human decision.
