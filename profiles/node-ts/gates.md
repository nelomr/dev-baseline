<!-- Injected by init into CLAUDE.md.tmpl: the GATES block replaces {{GATES}}, the COMMANDS block replaces {{COMMANDS}}. -->
<!-- GATES -->
- TS (`vite.config.ts`): cyclomatic complexity <= 8, nesting <= 2, <= 600 code lines per file, <= 60 per
  function, <= 25 statements, <= 5 params, 1 class per file, <= 3 nested callbacks (tests: 900 lines,
  4 callbacks, no function-length limit), eslint-plugin-security, no `eval` family, no `any`.
- Mutation (TS): `pnpm mutate <area>` (Stryker, areas in `scripts/mutate/areas.ts`), 100 % threshold.
<!-- COMMANDS -->
TS: `pnpm exec vp check` (format + lint + types), `pnpm exec vp test`, `pnpm leaks`, `pnpm suppressions`,
`pnpm mutate <area>`, `pnpm exec openspec validate --specs`.
