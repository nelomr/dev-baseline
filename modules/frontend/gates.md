<!-- Injected by init into AGENTS.md.tmpl: the GATES block replaces {{GATES}}. -->
<!-- GATES -->
- UX/a11y baseline: every expected desktop or web feature exists on each target OS/browser; accessibility
  is done wherever it is quick or cheap (labels, focus order, keyboard use, contrast, reduced motion).
- Frontend design work (UI, layout, motion) goes through the `impeccable` skill
  (`.agents/skills/impeccable/SKILL.md`, pinned in `PINNED.md`); its network, telemetry and update
  commands are denied in `scripts/agent-policy.json`.
- Anything a person sees (screens, components, pages, mockups, interface text) is designed, written and reviewed
  against the `interface-rules` skill (`.agents/skills/interface-rules/SKILL.md`); where it clashes with
  `impeccable`, `interface-rules` wins.
