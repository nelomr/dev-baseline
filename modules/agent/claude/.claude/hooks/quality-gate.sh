#!/bin/sh
# Claude Code PostToolUse adapter for Write/Edit/MultiEdit: reads the edited path from the hook input, runs
# scripts/check-file.sh and turns findings into exit 2, which feeds the report back to Claude.
# It uses the edited repository's own script, or the session project's when that repository has none.
set -u
command -v jq >/dev/null 2>&1 || { echo 'Quality gate skipped: jq is not installed.' >&2; exit 0; }
file=$(jq -r '.tool_input.file_path // empty')
[ -n "$file" ] && [ -f "$file" ] || exit 0
root=$(git -C "$(dirname "$file")" rev-parse --show-toplevel 2>/dev/null) || exit 0
script=$root/scripts/check-file.sh
[ -f "$script" ] || script=${CLAUDE_PROJECT_DIR:-$root}/scripts/check-file.sh
sh "$script" "$file" && exit 0
printf 'Quality gate failed for %s. Fix it before continuing; an exception is a human decision.\n' "$file" >&2
exit 2
