<!-- Injected by init into CLAUDE.md.tmpl: the GATES block replaces {{GATES}}, the COMMANDS block replaces {{COMMANDS}}. -->
<!-- GATES -->
- Rust (`clippy.toml`, `[workspace.lints]`): cognitive complexity 8, 60 lines per function, 5 args,
  pedantic deny, plus `scripts/rs-file-lines.ts` (600 code lines per file).
- Rust: `unsafe` forbidden; no `unwrap`/`expect`/`panic` outside tests; errors are typed.
- Mutation (Rust): `cargo mutants --package <crate>` (or `--in-diff`); any missed mutant fails.
<!-- COMMANDS -->
Rust: `cargo fmt --check`, `cargo clippy --all-targets -- -D warnings`, `cargo nextest run`,
`cargo deny check`, `node scripts/rs-file-lines.ts`, `node scripts/rs-domain-purity.ts`,
`cargo mutants --package <crate>`.
