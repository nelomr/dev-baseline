#!/bin/sh
# Claude Code PreToolUse adapter for Bash. The permissions in .claude/settings.json already deny or ask; this
# also catches what their patterns miss, such as `git -C dir stash` or a command inside `sh -c`.
set -u
answer() {
  jq -cn --arg decision "$1" --arg reason "$2" \
    '{hookSpecificOutput: {hookEventName: "PreToolUse", permissionDecision: $decision, permissionDecisionReason: $reason}}'
  exit 0
}
block() { echo "Policy hook: $1" >&2; exit 2; }

command -v jq >/dev/null 2>&1 || block 'jq is not installed, so commands cannot be checked. Ask the human to install it.'
command=$(jq -er '.tool_input.command') || block 'unreadable hook input.'
found=$(printf '%s\n' "$command" | sh "${CLAUDE_PROJECT_DIR:-.}/scripts/agent-policy.sh" command) || block 'scripts/agent-policy.sh failed.'
rule=${found#*	}
case "$found" in
  deny*) answer deny "Forbidden in this repository (rule: $rule)." ;;
  ask*) answer ask "Needs the human's permission each time (rule: $rule)." ;;
esac
