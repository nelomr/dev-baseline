<!-- Injected by init into AGENTS.md.tmpl: the GATES block replaces {{GATES}}. -->
<!-- GATES -->
- Rust (`clippy.toml`, `[workspace.lints]`): cognitive complexity 8, 60 lines per function, 5 args,
  pedantic deny, plus `scripts/rs-file-lines.sh` (600 code lines per file).
- Rust: `unsafe` forbidden; no `unwrap`/`expect`/`panic` outside tests; errors are typed.
- Mutation (Rust): `sh scripts/rs-mutate.sh <area>` (cargo-mutants, areas in the risk map of `.baseline.json`); a missed
  mutant fails a critical area.
