---
name: rust-conventions
description: Rust conventions and commands for this repository. Use for any work on .rs files, Cargo.toml or crates.
---

Read the project's architecture docs named in `AGENTS.md` ("Architecture") before creating a crate or changing
module boundaries; use the glossary terms exactly.

Commands:

```bash
cargo fmt --check
cargo clippy --workspace --all-targets -- -D warnings
cargo nextest run
cargo deny check
sh scripts/rs-file-lines.sh
sh scripts/rs-domain-purity.sh
cargo mutants --package <crate>   # uses nextest (.cargo/mutants.toml)
```

Rules:

- `unsafe` is forbidden.
- No `unwrap`, `expect` or `panic` outside tests; errors are typed.
- Never add `#[allow]` to pass a lint; an exception is a human decision recorded with reason and date
  (`scripts/lint-suppressions/exceptions.json`).
- Domain code is pure: no I/O, network, clock or framework imports (`scripts/rs-domain-purity.sh`).
- Files stay at or under 600 code lines (`scripts/rs-file-lines.sh`); functions at or under 60 lines.
- Mutation testing is mandatory for calculation and security code; a missed mutant is fixed with a test.
