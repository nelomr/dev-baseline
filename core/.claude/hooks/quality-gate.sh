#!/bin/sh
# PostToolUse gate for Write/Edit/MultiEdit (CLAUDE.md, "Quality gates"): lints only the edited file.
# TS/JS/Vue: `vp lint --format agent` with the root vite.config.ts. Rust: `cargo clippy` on the
# workspace (no single-file mode; skipped while it has no members) plus the domain purity scan and the
# 600-line file guard. Every source file also runs the lint-suppression guard. Exit 2 feeds the report
# back to Claude.
# Node comes from the nvm version in .nvmrc when installed. Without jq, vp or cargo it prints a
# one-line notice and exits 0.
set -u
command -v jq >/dev/null 2>&1 || { printf 'Quality gate skipped: jq not found.\n' >&2; exit 0; }
file=$(jq -r '.tool_input.file_path // empty')
[ -n "$file" ] && [ -f "$file" ] || exit 0
root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || root=${CLAUDE_PROJECT_DIR:-$(pwd)}
case "$file" in "$root"/*) ;; *) exit 0 ;; esac
case "$file" in */node_modules/* | */dist/* | */target/* | */coverage/*) exit 0 ;; esac
cd "$root" || exit 0

# Node version from .nvmrc: prepend the matching nvm bin so vp/node run on it whatever the caller's PATH.
if [ -f .nvmrc ]; then
  want=$(tr -d 'v \r\n' < .nvmrc)
  nvm_bin=
  for dir in "$HOME/.nvm/versions/node/v${want%%.*}".*; do
    [ -x "$dir/bin/node" ] && nvm_bin="$dir/bin"
  done
  [ -n "$nvm_bin" ] && PATH="$nvm_bin:$PATH" && export PATH
fi

case "$file" in
  *.ts | *.mts | *.cts | *.tsx | *.js | *.mjs | *.cjs | *.vue | *.rs)
    # The edited repository's own guard; the session project's one when that repository has none.
    script=scripts/lint-suppressions.ts
    [ -f "$script" ] || script=${CLAUDE_PROJECT_DIR:-$root}/scripts/lint-suppressions.ts
    if ! report=$(node "$script" "$file" 2>&1); then
      printf 'Lint suppression in %s. Remove it or ask the human for a recorded exception:\n%s\n' "$file" "$report" >&2
      exit 2
    fi ;;
esac

case "$file" in
  *.ts | *.mts | *.cts | *.tsx | *.js | *.mjs | *.cjs | *.vue)
    [ -x node_modules/.bin/vp ] || { printf 'Quality gate skipped: vp not installed.\n' >&2; exit 0; }
    if ! report=$(node_modules/.bin/vp lint --format agent -- "$file" 2>&1); then
      printf 'Quality gate failed for %s. Refactor before continuing:\n%s\n' "$file" "$report" >&2
      exit 2
    fi ;;
  *.rs)
    # Purity scan and file-lines run when the repo has them; clippy only with cargo and once the workspace has a member
    # (G1-1, G1-3).
    fail=0
    report=
    if [ -f scripts/rs-domain-purity.ts ]; then
      report=$(node scripts/rs-domain-purity.ts 2>&1) || { fail=1; report="$report
"; }
    fi
    if command -v cargo >/dev/null 2>&1; then
      members=$(cargo metadata --no-deps --format-version 1 2>/dev/null | jq -r '.workspace_members | length' 2>/dev/null)
      if [ "$members" != 0 ]; then
        out=$(cargo clippy --all-targets --quiet -- -D warnings 2>&1) || { fail=1; report="$report$out
"; }
      fi
    else
      printf 'Quality gate: cargo not found, clippy skipped.\n' >&2
    fi
    if [ -f scripts/rs-file-lines.ts ]; then
      out=$(node scripts/rs-file-lines.ts 2>&1) || { fail=1; report="$report$out
"; }
    fi
    if [ "$fail" = 1 ]; then
      printf 'Quality gate failed after editing %s. Refactor before continuing:\n%s\n' "$file" "$report" >&2
      exit 2
    fi ;;
esac
exit 0
