#!/bin/sh
# Log in through Tacet's lock screen instead of SDDM's. Run as root, from your own account:
#   sudo native/lock/login/install.sh            both files below, from the next boot on
#   sudo native/lock/login/install.sh --remove   SDDM's screen again
# If the lock screen ever fails: Ctrl+Alt+F3, log in, run --remove (or delete the first file), reboot.
set -eu
cd "$(dirname "$0")"
sddm=/etc/sddm.conf.d/10-tacet-login.conf pam=/etc/pam.d/tacet-lock
[ "$(id -u)" = 0 ] || { echo "run it with sudo" >&2; exit 1; }
if [ "${1:-}" = --remove ]; then
  rm -f "$sddm" "$pam"
  echo "removed: SDDM asks for the password from the next boot on"
  exit
fi
user=${SUDO_USER:-root}
[ "$user" != root ] || { echo "run it with sudo from your own account" >&2; exit 1; }
home=$(getent passwd "$user" | cut -d: -f6)
# without these the desktop would open with no lock on it
[ -x "$home/.local/bin/tacet-lock" ] && [ -x "$home/.local/lib/tacet/tacet-auth" ] || { echo "run native/lock/rebuild.sh first" >&2; exit 1; }
grep -q -- '--login' "$home/.local/bin/tacet-lock" || { echo "the installed tacet-lock is too old: run native/lock/rebuild.sh first" >&2; exit 1; }
grep -q -- 'tacet-lock --login' "$home/.config/hypr/conf/autostart.lua" || { echo "hypr/conf/autostart.lua doesn't start the lock" >&2; exit 1; }
[ -f /usr/share/wayland-sessions/hyprland.desktop ] || { echo "no Hyprland session" >&2; exit 1; }
install -Dm644 tacet-lock.pam "$pam"
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT
sed "s/@USER@/$user/" sddm.conf >"$tmp"
install -Dm644 "$tmp" "$sddm"
echo "installed $pam and $sddm: used from the next boot on"
