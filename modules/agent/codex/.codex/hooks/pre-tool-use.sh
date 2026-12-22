#!/bin/sh
# Codex PreToolUse adapter: exit 2 blocks the call and its stderr is the reason. A hook cannot ask the human, so
# a command on the ask list is left to the prefix rules of .codex/rules/baseline.rules, which prompt, and is
# blocked when they cannot express it.
set -u
block() { echo "Policy hook: $1" >&2; exit 2; }
root=$(cd "$(dirname "$0")/../.." && pwd -P)
policy() { sh "$root/scripts/agent-policy.sh" "$@" || block 'scripts/agent-policy.sh could not decide.'; }

command -v jq >/dev/null 2>&1 || block 'jq is not installed, so calls cannot be checked. Ask the human to install it.'
input=$(cat)
field() { printf '%s' "$input" | jq -er "$1" 2>/dev/null; }
tool=$(field .tool_name) || block 'unreadable hook input.'
text=$(field '.tool_input.command | if type == "array" then map(@sh) | join(" ") else . end') || block 'unreadable hook input.'
dir=$(field .cwd) || dir=$root

case "$text" in *'*** Begin Patch'*) patch=1 ;; *) patch=0 ;; esac
if [ "$tool" != Bash ] || [ "$patch" = 1 ]; then
  found=$(printf '%s\n' "$text" | policy patch "$dir") || exit 2
  [ -z "$found" ] || block "agents must not edit this file (rule: ${found#*	}). Give the human the change to make."
fi
[ "$tool" = Bash ] && [ "$patch" = 0 ] || exit 0

found=$(printf '%s\n' "$text" | policy command) || exit 2
rule=${found#*	}
case "$found" in
  deny*) block "forbidden in this repository (rule: $rule)." ;;
  ask*)
    # Codex splits a chain and applies prefix rules only when it is made of plain words joined by && || ; or |.
    prefix=${rule%\*}
    prefix=${prefix% }
    words=$(printf '%s' "$text" | sed 's/ && / ; /g')
    case "$words" in *[!A-Za-z0-9_./:@%+,=\;\|\ -]*) prefix= ;; esac
    if [ -n "$prefix" ]; then
      case "$words" in "$prefix" | "$prefix "* | *"; $prefix" | *"; $prefix "*) exit 0 ;; esac
    fi
    block "this needs the human each time (rule: $rule). Ask them to run it." ;;
esac
