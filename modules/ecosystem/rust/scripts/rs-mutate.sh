#!/bin/sh
# Runs cargo-mutants on one area of the risk map in .baseline.json: `sh scripts/rs-mutate.sh <area>`. A surviving
# mutant fails a critical area and is only reported in a standard one.
set -u
cd "$(dirname "$0")/.." || exit 1
name=${1:-}
area=$(jq -ec --arg name "$name" '.risk.areas[$name] // empty' .baseline.json) || {
  echo "mutate: unknown area \"$name\". Known areas: $(jq -r '.risk.areas // {} | keys | join(", ")' .baseline.json)" >&2
  exit 2
}
tier=$(printf '%s' "$area" | jq -r .tier)
if [ "$tier" = low ]; then
  echo "mutate: \"$name\" is a low-risk area: it needs no mutation run." >&2
  exit 2
fi
set --
paths=$(printf '%s' "$area" | jq -r '.paths[]')
while IFS= read -r path; do
  case "$path" in
    !*) set -- "$@" --exclude "${path#!}" ;;
    *) set -- "$@" --file "$path" ;;
  esac
done <<PATHS
$paths
PATHS
cargo mutants "$@"
status=$?
# cargo-mutants exits with 2 for a missed mutant and 3 for a timeout; anything else is a broken run.
if [ "$tier" = standard ]; then
  case "$status" in 2 | 3) echo 'mutate: standard risk, reported only.' >&2; exit 0 ;; esac
fi
exit "$status"
