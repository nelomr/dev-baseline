#!/bin/sh
# Post-edit check of one file (AGENTS.md, "Quality gates"). It knows nothing about coding agents: each agent's
# hook passes the path and adapts the answer. Exit 0: clean or not checked. Exit 1: findings, on stderr.
# Exit 2: wrong use.
# Every source file runs the lint-suppression guard. TS/JS/Vue: `vp lint` with the root vite.config.ts.
# Rust: clippy on the workspace (it has no single-file mode; skipped while there are no members) plus the
# guards of the rust profile, when the repo has them. A linter that is not installed gives a notice, not a
# finding: the commit hooks and CI still run it.
set -u
[ $# -eq 1 ] || { echo 'usage: check-file.sh <path>' >&2; exit 2; }
[ -f "$1" ] || exit 0
own=$(cd "$(dirname "$0")" && pwd -P)
file=$(cd "$(dirname "$1")" && pwd -P)/${1##*/}
root=$(git -C "${file%/*}" rev-parse --show-toplevel 2>/dev/null) || exit 0
case "$file" in "$root"/*) ;; *) exit 0 ;; esac
case "$file" in */node_modules/* | */dist/* | */target/* | */coverage/*) exit 0 ;; esac
cd "$root" || exit 0

failed=0
# Runs a command and prints its output only when it fails.
gate() {
  report=$("$@" 2>&1) && return 0
  printf '%s\n' "$report" >&2
  failed=1
}

# The Node version of .nvmrc, when nvm has it, whatever the caller's PATH.
use_nvmrc() {
  [ -f .nvmrc ] || return 0
  want=$(tr -d 'v \r\n' < .nvmrc)
  for dir in "$HOME/.nvm/versions/node/v${want%%.*}".*; do
    [ -x "$dir/bin/node" ] && PATH="$dir/bin:$PATH"
  done
  export PATH
}

case "$file" in
  *.ts | *.mts | *.cts | *.tsx | *.js | *.mjs | *.cjs | *.vue | *.rs) gate "$own/lint-suppressions.sh" "$file" ;;
esac

case "$file" in
  *.ts | *.mts | *.cts | *.tsx | *.js | *.mjs | *.cjs | *.vue)
    if [ -x node_modules/.bin/vp ]; then
      use_nvmrc
      gate node_modules/.bin/vp lint --format agent -- "$file"
    else
      echo 'check-file: vp is not installed, lint skipped.' >&2
    fi ;;
  *.rs)
    for script in scripts/rs-domain-purity.sh scripts/rs-file-lines.sh; do
      [ ! -f "$script" ] || gate "$script"
    done
    if command -v cargo >/dev/null 2>&1; then
      members=$(cargo metadata --no-deps --format-version 1 2>/dev/null | jq -r '.workspace_members | length' 2>/dev/null)
      [ "$members" = 0 ] || gate cargo clippy --workspace --all-targets --quiet -- -D warnings
    else
      echo 'check-file: cargo is not installed, clippy skipped.' >&2
    fi ;;
esac
[ "$failed" = 0 ] || exit 1
