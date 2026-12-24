#!/bin/sh
# Build and install the lock screen into ~/.local: bin/tacet-lock, lib/tacet/{lock.js,tacet-auth,sounds}.
# Run it after changing widget/lock/ or this folder. `--test DIR` installs into DIR instead, with a
# password check that follows DIR/pam.d rather than the system's (scripts/dock-lab).
set -eu
cd "$(dirname "$0")"
prefix=$HOME/.local test=
[ "${1:-}" = --test ] && { prefix=$2; test="-DTEST_CONFDIR=\"$2/pam.d\""; }
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
cc -std=gnu11 -O2 -Wall -Wextra -Werror -fstack-protector-strong -D_FORTIFY_SOURCE=3 $test auth.c -o "$tmp/tacet-auth" -lpam
ags bundle --gtk 4 --root ../.. ../../widget/lock/lock.ts "$tmp/bundle"
# ags wraps the module in a script that unpacks it at every start: keep the module only
sed -n '/<<EOF/,/^EOF$/p' "$tmp/bundle" | sed '1d;$d' | base64 -d >"$tmp/lock.js"
grep -q Gtk4SessionLock "$tmp/lock.js" || { echo "ags bundle's format has changed" >&2; exit 1; }
install -Dm755 tacet-lock "$prefix/bin/tacet-lock"
install -Dm755 "$tmp/tacet-auth" "$prefix/lib/tacet/tacet-auth"
install -Dm644 "$tmp/lock.js" "$prefix/lib/tacet/lock.js"
install -Dm644 -t "$prefix/lib/tacet/sounds" ../../assets/sounds/open.wav ../../assets/sounds/close.wav
echo "installed into $prefix"
