#!/bin/sh
# Mechanical checks from PRINCIPLES.md P8 (one kit) on the lines a change adds, so judgment is left
# for what a script can't see. usage: ui-lint.sh [--all] [BASE]   (BASE defaults to HEAD)
#   errors (exit 1): hex colours, rgba(<number>…), hardcoded durations in SCSS
#   warnings: bare font-size, odd px spacing, infinite animations, a raw rgba() in TS
# Allowed by design: colors.scss and _tokens.scss (the token sources), generated _motion/_tracking.
set -eu
cd "$(dirname "$0")/.."
all=0; [ "${1:-}" = --all ] && { all=1; shift; }
base=${1:-HEAD}

skip='(^|/)(colors\.scss|_tokens\.scss|_motion\.scss|_tracking\.scss)$|\.test\.ts$|^(node_modules|@girs|native|docs)/'

# "file:line:text" for each added line (or every line with --all) in styles/, widget/, service/, app.ts
lines() {
  if [ $all = 1 ]; then
    git ls-files styles widget service app.ts style.scss | grep -Ev "$skip" | grep -E '\.(scss|ts|tsx)$' |
      while read -r f; do grep -n '' "$f" | sed "s|^|$f:|"; done
  else
    { git diff -U0 "$base" -- styles widget service app.ts style.scss
      git ls-files -o --exclude-standard styles widget service | while read -r f; do git diff -U0 --no-index /dev/null "$f" || true; done
    } | awk '
      /^\+\+\+ / { f = substr($2, 3); next }
      /^@@/ { split($3, a, ","); n = substr(a[1], 2); next }
      /^\+/ { print f ":" n ":" substr($0, 2); n++ }' | grep -Ev "^[^:]*($skip)" || true
  fi
}

out=$(lines)
errs=0
report() { # level pattern message [file-filter]
  hits=$(printf '%s\n' "$out" | grep -E "${4:-.}" | grep -Ev '^[^:]+:[0-9]+:\s*//' | grep -E "^[^:]+:[0-9]+:.*$2" || true)
  [ -n "$hits" ] || return 0
  printf '%s: %s\n' "$1" "$3"
  printf '%s\n' "$hits" | sed 's/^/  /' | cut -c1-160
  [ "$1" = error ] && errs=$((errs + 1))
  return 0
}

report error '#[0-9a-fA-F]{3,8}\b' 'hex colour: use a colour token (P8)' '\.(scss|ts|tsx):'
report error 'rgba\(\s*[0-9.]+\s*,' 'rgba(<number>…): use rgba($token, a) (P8)' '\.scss:'
report error '(transition|animation)[^;]*[^-a-z$][0-9.]+m?s\b' 'hardcoded duration: use $dur-* (P4, P8)' '\.scss:'
report warn  'rgba\(\s*[0-9.]+\s*,' 'raw rgba() in TS: fine for cairo only if it comes from a token' '\.tsx?:'
report warn  '^\s*font-size:' 'bare font-size: use @include text-size(), unless it is a glyph (DESIGN.md)' '\.scss:'
report warn  '(padding|margin|gap|spacing)[^;]*[^0-9][13579]px' 'odd px spacing: check it is on the 4px grid or an optical fix (P9)' '\.scss:'
report warn  'infinite' 'infinite animation: only for urgent state (P1, P4)' '\.scss:'

[ $errs = 0 ] && echo "ui-lint: ok" || { echo "ui-lint: $errs error kind(s)"; exit 1; }
