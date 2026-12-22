#!/bin/sh
# Fail when a Rust domain file names an adapter, I/O, a runtime, a framework or the wall clock.
# Scans src/domain.rs and src/domain/**/*.rs of crates/*/* and verticals/*/crates/* by string matching (no
# Rust parser). Lines starting with `//` are skipped. A `use` statement is joined up to its `;`, its `{}`
# groups are expanded into full paths and each path is matched; its first line is reported.
set -u
for zone in crates verticals; do
  [ ! -d "$zone" ] || find "$zone" \( -name target -o -name node_modules -o -name dist \) -prune -o -name '*.rs' ! -type d -print
done | grep -E '^(crates/[^/]+/[^/]+|verticals/[^/]+/crates/[^/]+)/src/(domain/.+|domain)\.rs$' | LC_ALL=C sort | LC_ALL=C awk '
  # Whether `name` occurs in `text` with no word character on either side.
  function word(text, name,   offset, at, before, after) {
    offset = 0
    while ((at = index(substr(text, offset + 1), name)) > 0) {
      at += offset
      before = at > 1 ? substr(text, at - 1, 1) : ""
      after = substr(text, at + length(name), 1)
      if (before !~ /[A-Za-z0-9_]/ && after !~ /[A-Za-z0-9_]/) return 1
      offset = at
    }
    return 0
  }
  # Adds every full path of a `use` tree to `uses`.
  function expand(text,   open, close_at, depth, i, char, head, tail, inner, start) {
    open = index(text, "{")
    if (!open) { uses[++use_count] = text; return }
    close_at = length(text)
    depth = 0
    for (i = open; i <= length(text); i++) {
      char = substr(text, i, 1)
      if (char == "{") depth++
      if (char == "}" && --depth == 0) { close_at = i; break }
    }
    head = substr(text, 1, open - 1)
    tail = substr(text, close_at + 1)
    inner = substr(text, open + 1, close_at - open - 1)
    depth = 0
    start = 1
    for (i = 1; i <= length(inner); i++) {
      char = substr(inner, i, 1)
      if (char == "{") depth++
      if (char == "}") depth--
      if (char == "," && depth == 0) { expand(head substr(inner, start, i - start) tail); start = i + 1 }
    }
    expand(head substr(inner, start) tail)
  }
  function after_visibility(text) {
    gsub(/^[ \t\r]+|[ \t\r]+$/, "", text)
    if (text !~ /^pub[ \t(]/) return text
    text = substr(text, 4)
    sub(/^[ \t]+/, "", text)
    if (substr(text, 1, 1) == "(") { text = substr(text, index(text, ")") + 1); sub(/^[ \t]+/, "", text) }
    return text
  }
  function squeeze(text) { gsub(/[ \t\r]/, "", text); return text }
  function report(line, name) { print "rs-domain-purity: " path ":" line " uses " name; bad = 1 }
  function end_use(   i, j, hit) {
    sub(/;.*/, "", statement)
    use_count = 0
    expand(statement)
    for (i = 1; i <= names; i++) {
      hit = 0
      for (j = 1; j <= use_count; j++)
        if (word(uses[j], forbidden[i]) || (forbidden[i] in crate && index(uses[j], forbidden[i]) == 1)) hit = 1
      if (hit) report(first, forbidden[i])
    }
    in_use = 0
  }
  function scan(line, text,   comment, code, i) {
    comment = text ~ /^[ \t]*\/\//
    if (comment) return
    if (in_use) {
      statement = statement squeeze(text)
      if (index(text, ";")) end_use()
      return
    }
    code = after_visibility(text)
    if (code ~ /^use[ \t]/) {
      in_use = 1
      first = line
      statement = squeeze(substr(code, 4))
      if (index(text, ";")) end_use()
      return
    }
    for (i = 1; i <= names; i++) if (word(text, forbidden[i])) report(line, forbidden[i])
  }
  BEGIN {
    names = split("crate::adapters super::adapters std::fs std::net std::process tokio tauri reqwest rusqlite " \
      "SystemTime::now Instant::now Utc::now Local::now", forbidden, " ")
    crate["tokio"]; crate["tauri"]; crate["reqwest"]; crate["rusqlite"]
  }
  {
    path = $0
    number = 0
    in_use = 0
    while ((getline source < path) > 0) scan(++number, source)
    if (in_use) end_use()
    close(path)
  }
  END { exit bad }
' >&2
