#!/bin/sh
# Codex PostToolUse adapter: runs scripts/check-file.sh on every file of the patch. Exit 2 replaces the tool
# result with stderr, so the agent reads the findings.
set -u
root=$(cd "$(dirname "$0")/../.." && pwd -P)
command -v jq >/dev/null 2>&1 || { echo 'Quality gate skipped: jq is not installed.' >&2; exit 0; }
input=$(cat)
dir=$(printf '%s' "$input" | jq -r '.cwd // empty')
cd "${dir:-$root}" || exit 0
failed=0
paths=$(printf '%s' "$input" | jq -r '.tool_input.command | if type == "array" then join("\n") else . end' |
  sed -En 's/^[[:space:]]*\*\*\* (Add File|Update File|Move to): *//p' | sed 's/[[:space:]]*$//')
while IFS= read -r path; do
  [ -n "$path" ] && [ -f "$path" ] || continue
  sh "$root/scripts/check-file.sh" "$path" </dev/null || failed=1
done <<PATHS
$paths
PATHS
[ "$failed" = 0 ] && exit 0
echo 'The edit was applied, but the quality gate failed. Fix it before continuing; an exception is a human decision.' >&2
exit 2
