#!/bin/sh
# Antigravity adapter. Its hooks fail open: a non-zero exit or invalid JSON is ignored. So this always exits 0
# with a JSON answer, and answers deny when it cannot decide.
#   antigravity.sh pre   PreToolUse: decides on a command or on the path of an edit
#   antigravity.sh post  PostToolUse: adds the findings of scripts/check-file.sh to the result of the edit
set -u
event=${1:-pre}
root=$(cd "$(dirname "$0")/../.." && pwd -P)
if ! command -v jq >/dev/null 2>&1; then
  [ "$event" = post ] && { echo '{}'; exit 0; }
  echo '{"decision":"deny","reason":"jq is not installed, so calls cannot be checked. Ask the human to install it."}'
  exit 0
fi
input=$(cat)
field() { printf '%s' "$input" | jq -er "$1" 2>/dev/null; }
decide() { jq -cn --arg decision "$1" --arg reason "$2" '{decision: $decision, reason: $reason}'; exit 0; }

if [ "$event" = post ]; then
  path=$(field .toolCall.args.Path) || { echo '{}'; exit 0; }
  dir=$(field .cwd) || dir=$root
  case "$path" in /*) ;; *) path=$dir/$path ;; esac
  if report=$(sh "$root/scripts/check-file.sh" "$path" 2>&1 </dev/null); then echo '{}'; exit 0; fi
  printf '%s' "$input" | jq -c --arg report "$report" '{overwriteResult: ((.result // "") +
    "\n\nThe edit was applied, but the quality gate failed. Fix it before continuing; an exception is a human decision.\n" + $report)}'
  exit 0
fi

case "$(field .toolCall.name)" in
  run_command)
    text=$(field .toolCall.args.CommandLine) || decide deny 'Unreadable hook input.'
    found=$(printf '%s\n' "$text" | sh "$root/scripts/agent-policy.sh" command 2>/dev/null) || decide deny 'scripts/agent-policy.sh could not decide.' ;;
  write_file | edit_file)
    path=$(field .toolCall.args.Path) || decide deny 'Unreadable hook input.'
    dir=$(field .cwd) || dir=$root
    found=$(sh "$root/scripts/agent-policy.sh" path "$path" "$dir" 2>/dev/null) || decide deny 'scripts/agent-policy.sh could not decide.' ;;
  *) decide deny 'Unreadable hook input.' ;;
esac
rule=${found#*	}
case "$found" in
  deny*) decide deny "Agents must not do this in this repository (rule: $rule)." ;;
  ask*) decide force_ask "Needs the human's permission each time (rule: $rule)." ;;
esac
echo '{}'
