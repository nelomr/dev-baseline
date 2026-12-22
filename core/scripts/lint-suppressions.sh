#!/bin/sh
# Lint-suppression guard: no comment or attribute may turn a lint off, and a mutation annotation needs a
# reason. Scans the given files, else every tracked one. An approved exception goes in
# lint-suppressions/exceptions.json. Findings go to stderr as `path:line: kind: text`; exit 1 on any.
set -u
cd "$(dirname "$0")/.." || exit 1
command -v jq >/dev/null 2>&1 || { echo 'lint-suppressions: jq is not installed.' >&2; exit 1; }

# One "path<TAB>pattern" line per exception.
EXCEPTIONS=$(jq -r '
  def text: type == "string" and . != "" and (test("[\n\r]") | not);
  if type == "array" and all(.[]; type == "object" and ([.path, .pattern, .reason, .date] | all(text)))
  then .[] | "\(.path)\t\(.pattern)" else error("invalid") end
' scripts/lint-suppressions/exceptions.json 2>/dev/null) || {
  echo 'lint-suppressions/exceptions.json must list {path, pattern, reason, date}, each a one-line text' >&2
  exit 1
}
export EXCEPTIONS

root=$(pwd -P)
list() {
  if [ $# -gt 0 ]; then
    for path in "$@"; do printf '%s\n' "${path#"$root"/}"; done
  else
    git -c core.quotePath=false ls-files
  fi
}

# Every keyword is assembled from parts so this file never contains one of the patterns it looks for.
list "$@" | grep -E '\.(ts|mts|cts|tsx|js|mjs|cjs|vue|rs)$' | while IFS= read -r path; do
  [ -f "$path" ] && printf '%s\n' "$path"
done | LC_ALL=C awk '
  function excepted(path, text,   i) {
    for (i = 1; i <= count; i++) if (paths[i] == path && index(text, patterns[i])) return 1
    return 0
  }
  function kind(text,   rest) {
    if (text ~ linter || text ~ rust) return "suppression"
    if (match(text, stryker)) {
      rest = substr(text, RSTART + RLENGTH)
      if (rest !~ /^[A-Za-z0-9_]/) return rest ~ /:[ \t]*[^ \t]/ ? "" : unreasoned
    }
    if (match(text, mutants)) return substr(text, RLENGTH + 1) ~ /^[ \t]*\/\/[ \t]*[^ \t]/ ? "" : unreasoned
    return ""
  }
  BEGIN {
    off = "dis" "able"
    linter = "(ox|es)lint-" off
    rust = "^#!?\\[(al" "low|ex" "pect)\\("
    stryker = "Stryker " off
    mutants = "^#\\[mutants::sk" "ip\\]"
    unreasoned = "annotation-without-reason"
    total = split(ENVIRON["EXCEPTIONS"], entries, "\n")
    for (i = 1; i <= total; i++) if (tab = index(entries[i], "\t")) {
      paths[++count] = substr(entries[i], 1, tab - 1)
      patterns[count] = substr(entries[i], tab + 1)
    }
  }
  {
    path = $0
    line = 0
    while ((getline text < path) > 0) {
      line++
      gsub(/^[ \t\r]+|[ \t\r]+$/, "", text)
      found = kind(text)
      if (found == "" || excepted(path, text)) continue
      print path ":" line ": " found ": " text
      bad = 1
    }
    close(path)
  }
  END { exit bad }
' >&2
