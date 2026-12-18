---
name: rust-conventions
description: Rust conventions and commands for this repository. Use for any work on .rs files, Cargo.toml or crates.
---

Read the project's architecture docs named in `CLAUDE.md` section 3 before creating a crate or changing
module boundaries; use the glossary terms exactly.

Commands:

```bash
cargo fmt --check
cargo clippy --all-targets -- -D warnings
cargo nextest run
cargo deny check
node scripts/rs-file-lines.ts
node scripts/rs-domain-purity.ts
cargo mutants --package <crate>   # uses nextest (.cargo/mutants.toml)
```

Rules:

- `unsafe` is forbidden.
- No `unwrap`, `expect` or `panic` outside tests; errors are typed.
- Never add `#[allow]` to pass a lint; an exception is a human decision recorded with reason and date
  (`scripts/lint-suppressions/exceptions.json`).
- Domain code is pure: no I/O, network, clock or framework imports (`scripts/rs-domain-purity.ts`).
- Files stay at or under 600 code lines (`scripts/rs-file-lines.ts`); functions at or under 60 lines.
- Mutation testing is mandatory for calculation and security code; a missed mutant is fixed with a test.
