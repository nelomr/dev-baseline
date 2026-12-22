#!/bin/sh
# Leak scan of the uncommitted work, with the same config as the pre-commit hook and CI: the staged diff,
# the unstaged diff and every untracked file. Agents never stage, so the hook alone only sees their work at
# commit time; this script lets them catch leaks before handing it over.
set -u
cd "$(dirname "$0")/.." || exit 1
gitleaks version >/dev/null 2>&1 || {
  echo 'leaks: gitleaks is not installed. gitleaks 8.30.1 is required (https://github.com/gitleaks/gitleaks#installing).' >&2
  exit 1
}

scan() { gitleaks "$@" --redact --no-banner --config .gitleaks.toml </dev/null; }
failed=0
scan git --pre-commit --staged || failed=1
scan git --pre-commit || failed=1
untracked=$(git -c core.quotePath=false ls-files --others --exclude-standard) || exit 1
while IFS= read -r path; do
  [ -z "$path" ] || scan dir "$path" || failed=1
done <<LIST
$untracked
LIST
exit "$failed"
