#!/bin/sh
# Clippy has no file-length lint: fail when a .rs file under crates/, apps/ or verticals/ exceeds 600 code
# lines (blank lines and `//` comment lines excluded), matching the TS max-lines gate.
set -u
for zone in crates apps verticals; do
  [ ! -d "$zone" ] || find "$zone" \( -name target -o -name node_modules -o -name dist \) -prune -o -name '*.rs' ! -type d -print
done | LC_ALL=C sort | LC_ALL=C awk -v limit=600 '
  {
    path = $0
    code = 0
    while ((getline text < path) > 0) if (text !~ /^[ \t\r]*(\/\/.*)?$/) code++
    close(path)
    if (code > limit) {
      print "rs-file-lines: " path " has more than " limit " code lines"
      bad = 1
    }
  }
  END { exit bad }
' >&2
