#!/bin/sh
# Decides what scripts/agent-policy.json says about a command or a path. It knows nothing about coding agents:
# each agent's hook calls it and adapts the answer.
#   agent-policy.sh command        reads a shell command on stdin
#   agent-policy.sh path <p> [dir] a path, relative to dir (default: the current one)
#   agent-policy.sh patch [dir]    reads a patch on stdin ("*** Update File: <p>" and its variants)
# Prints nothing when it is allowed, else one line: "deny<TAB><rule>" or "ask<TAB><rule>". Exit 3: it could not
# decide, so the caller must deny.
set -u
here=$(cd "$(dirname "$0")" && pwd -P) || exit 3
command -v jq >/dev/null 2>&1 || { echo 'agent-policy: jq is not installed.' >&2; exit 3; }
rules() { jq -er "$1 | .[]" "$here/agent-policy.json" 2>/dev/null; }

# One simple command per line: split on shell operators outside quotes, quotes and redirections removed, wrappers
# and git's global options dropped, so that `cd x && sudo git -C y "stash" > z` gives `git stash`. The text given to
# `sh -c`, `eval` or a shell's heredoc is split too; comments and other heredocs are left out. A git command also
# gives one line per option (`git reset x --hard` gives `git reset --hard`, `-uf` gives `-u` and `-f`), because git
# takes options in any place, and one without options.
simple_commands() {
  LC_ALL=C awk '
    # \001 is a blank inside quotes; \002 starts the target of a redirection, after its file descriptor.
    function emit(text,   word) {
      gsub(/[ \t\r\n]+/, " ", text)
      gsub(/ ?[0-9]*\002[^ ]*/, "", text)
      sub(/^ /, "", text)
      sub(/ $/, "", text)
      text = text " "
      while (match(text, /^([A-Za-z_][A-Za-z0-9_]*=[^ ]*|command|exec|nohup|builtin|then|do|else|if|while|until|!|\{|[A-Za-z0-9_-]+_ \{|time( -p)?|sudo( -[ugpCDhRTU] [^ ]+| -[^ ]+)*|env( -[uCS] [^ ]+| -[^ ]*)*|nice( -n [^ ]+| -[^ ]+)*|timeout( -[ks] [^ ]+| -[^ ]+)* [0-9.]+[smhd]?|xargs( -[adEeIiLlnPs] [^ ]+| -[^ ]+)*|find .* -(exec|execdir|ok|okdir)|[^ ]*git submodule foreach( --recursive| -q| --quiet)*) /))
        text = substr(text, RLENGTH + 1)
      word = text
      sub(/ .*/, "", word)
      if (word ~ /\/git$/) text = "git" substr(text, length(word) + 1)
      while (match(text, /^git (-[Cc] [^ ]+|--git-dir[= ][^ ]+|--work-tree[= ][^ ]+|--namespace[= ][^ ]+|--no-pager|--paginate|-[pP]|--bare|--no-optional-locks|--literal-pathspecs) /))
        text = "git " substr(text, RLENGTH + 1)
      sub(/ $/, "", text)
      if (text != "") print text
      if (text ~ /^git [^ ]+ /) emit_options(text)
    }
    function emit_options(text,   words, count, i, k, plain) {
      count = split(text, words, " ")
      plain = "git " words[2]
      for (i = 3; i <= count; i++) {
        if (words[i] !~ /^-/) plain = plain " " words[i]
        if (words[i] ~ /^[-:+.]/) print "git " words[2] " " words[i]
        if (words[i] ~ /^-[A-Za-z][A-Za-z]+$/)
          for (k = 2; k <= length(words[i]); k++) print "git " words[2] " -" substr(words[i], k, 1)
      }
      print plain
    }
    # Reads the heredocs announced on a line, from the position after it; returns the position after them. A shell on
    # that line runs them.
    function skip_heredocs(text, from, line,   n, rest, end, body, row, shell) {
      shell = line ~ /(^|[ \t|;&(\/])(ba|z|da|k)?sh([ \t<]|$)/
      for (n = 1; n <= waiting; n++) {
        body = ""
        while (from <= length(text)) {
          rest = substr(text, from)
          end = index(rest, "\n")
          if (end == 0) end = length(rest) + 1
          row = substr(rest, 1, end - 1)
          from += end
          if (strip[n]) sub(/^\t+/, "", row)
          if (row == marker[n]) break
          body = body row "\n"
        }
        if (shell) queue[++last] = body
      }
      waiting = 0
      return from
    }
    function announce_heredoc(rest,   word, size) {
      match(rest, /^<<-?[ \t]*[^ \t\n;&|<>()]+/)
      size = RLENGTH
      if (size < 3) return 0
      word = substr(rest, 1, size)
      strip[++waiting] = word ~ /^<<-/
      sub(/^<<-?[ \t]*/, "", word)
      gsub(/["\047\\]/, "", word)
      marker[waiting] = word
      return size
    }
    function split_commands(text,   i, char, quote, piece, inner, runs, depth, pieces, quotes, inners, run_flags, ticks, line_start, size) {
      quote = piece = inner = ""
      runs = depth = waiting = 0
      line_start = 1
      for (i = 1; i <= length(text); i++) {
        char = substr(text, i, 1)
        if (char == "\\" && quote != "\047") {
          i++
          char = substr(text, i, 1)
          if (char != "\n") { piece = piece (char ~ /[ \t]/ ? "\001" : char); inner = inner char }
        } else if (quote == "" && char == "#" && piece ~ /(^|[ \t])$/) {
          while (i < length(text) && substr(text, i + 1, 1) != "\n") i++
        } else if (quote == "" && (char == "\"" || char == "\047")) {
          quote = char
          inner = ""
          runs = piece ~ /(^|[ \t\/])(ba|z|da|k)?sh([ \t]+-[^ \t]+)*[ \t]+-[a-zA-Z]*c[ \t]+$/ || piece ~ /(^|[ \t])(eval|foreach([ \t]+--?[a-z]+)*)[ \t]+$/
        } else if (quote != "" && char == quote) {
          quote = ""
          if (runs) queue[++last] = inner
        } else if (quote != "\047" && !(char == "`" && ticks[depth]) && (char == "`" || (char == "$" && substr(text, i + 1, 1) == "(") || (quote == "" && char == "("))) {
          # A substitution or subshell is a command of its own, with its own quoting: the outer one waits.
          if (char == "$") i++
          pieces[++depth] = piece
          quotes[depth] = quote
          inners[depth] = inner
          run_flags[depth] = runs
          ticks[depth] = char == "`"
          quote = piece = ""
        } else if (quote == "" && (char == ")" || char == "`")) {
          emit(piece)
          piece = ""
          if (depth > 0) {
            piece = pieces[depth] "_"
            quote = quotes[depth]
            inner = inners[depth]
            runs = run_flags[depth--]
          }
        } else if (quote == "" && char == "<" && substr(text, i, 3) != "<<<" && (size = announce_heredoc(substr(text, i)))) {
          i += size - 1
          piece = piece " "
        } else if (quote == "" && char ~ /[<>]/) {
          while (substr(text, i + 1, 1) ~ /[<>&|]/) i++
          while (substr(text, i + 1, 1) ~ /[ \t]/) i++
          piece = piece "\002"
        } else if (quote == "" && char ~ /[;&|\n]/) {
          emit(piece)
          piece = ""
          if (char == "\n") {
            if (waiting) i = skip_heredocs(text, i + 1, substr(text, line_start, i - line_start)) - 1
            line_start = i + 1
          }
        } else {
          piece = piece (quote != "" && char ~ /[ \t\n]/ ? "\001" : char)
          inner = inner char
        }
      }
      emit(piece)
      while (depth > 0) emit(pieces[depth--])
    }
    { text = text $0 "\n" }
    END {
      queue[last = 1] = text
      for (next_one = 1; next_one <= last; next_one++) split_commands(queue[next_one])
    }
  '
}

# matching <decision> <jq list> <values, one per line>: the first rule that matches one of the values.
matching() {
  list=$(rules "$2") || [ $? -eq 4 ] || exit 3
  while IFS= read -r value; do
    [ -n "$value" ] || continue
    while IFS= read -r rule; do
      # `git gc *` is also `git gc` alone.
      # shellcheck disable=SC2254 # the rule is a pattern
      case "$value" in $rule | ${rule% \*}) [ -z "$rule" ] || { printf '%s\t%s\n' "$1" "$rule"; exit 0; } ;; esac
    done <<RULES
$list
RULES
  done <<VALUES
$3
VALUES
}

check_command() {
  simple=$(simple_commands) || exit 3
  matching deny .commands.deny "$simple"
  matching ask .commands.ask "$simple"
}

# The path as the repository names it: absolute, without `.`, `..` or links in its folder, in lower case
# (macOS and Windows ignore case), and then relative to the root. Nothing for a path outside.
repo_path() {
  case "$1" in /*) full=$1 ;; *) full=$2/$1 ;; esac
  full=$(printf '%s\n' "$full" | awk -F/ '{
    n = 0
    for (i = 1; i <= NF; i++) {
      if ($i == "" || $i == ".") continue
      if ($i == "..") { if (n > 0) n--; continue }
      part[++n] = $i
    }
    path = ""
    for (i = 1; i <= n; i++) path = path "/" part[i]
    print path
  }')
  folder=${full%/*}
  rest=${full##*/}
  while [ -n "$folder" ] && [ ! -d "$folder" ]; do
    rest=${folder##*/}/$rest
    folder=${folder%/*}
  done
  full=$(cd "${folder:-/}" && pwd -P)/$rest
  root=$(cd "$here/.." && pwd -P)
  lower=$(printf '%s\n' "$full" | tr '[:upper:]' '[:lower:]')
  root=$(printf '%s\n' "$root" | tr '[:upper:]' '[:lower:]')
  case "$lower" in "$root"/*) printf '%s\n' "${lower#"$root"/}" ;; esac
}

check_path() {
  matching deny '.paths | map(ascii_downcase)' "$(repo_path "$1" "$2")"
}

case "${1:-}" in
  command) check_command ;;
  path) check_path "$2" "${3:-$(pwd)}" ;;
  patch)
    paths=$(sed -En 's/^[[:space:]]*\*\*\* (Add File|Update File|Delete File|Move to): *//p' | sed 's/[[:space:]]*$//')
    [ -n "$paths" ] || { echo 'agent-policy: no file named in the patch.' >&2; exit 3; }
    while IFS= read -r path; do
      found=$(check_path "$path" "${2:-$(pwd)}") || exit 3
      [ -z "$found" ] || { printf '%s\n' "$found"; exit 0; }
    done <<PATHS
$paths
PATHS
    ;;
  *) echo 'usage: agent-policy.sh command | path <path> [dir] | patch [dir]' >&2; exit 3 ;;
esac
