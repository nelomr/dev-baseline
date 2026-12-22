@AGENTS.md

<!-- baseline:begin claude -->

## Claude Code

- Delegate with the plain Agent tool (`general-purpose`) and set the model of each task from its tier in
  `docs/process/orchestration.md`: deep is Opus, standard is Sonnet, light is Haiku.
- `.claude/settings.json` holds the permissions and hooks, committed so that worktree and cloud sessions get them.
- Skills live in `.agents/skills/`; `.claude/skills/` links to them.

<!-- baseline:end claude -->
