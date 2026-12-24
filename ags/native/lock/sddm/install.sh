#!/bin/sh
# SDDM's screen (seen after a log out) looks like Tacet's lock screen. Run as root, from your own account:
#   sudo native/lock/sddm/install.sh            again after changing this folder
#   sudo native/lock/sddm/install.sh --remove   the stock screen again
# If the screen ever fails: Ctrl+Alt+F3, log in, run --remove, then `sudo systemctl restart sddm`.
# DESTDIR=DIR installs into DIR instead, without root, to look at the result.
set -eu
cd "$(dirname "$0")"
root=${DESTDIR:-}
theme=$root/usr/share/sddm/themes/tacet conf=$root/etc/sddm.conf.d/20-tacet-theme.conf state=$root/var/lib/tacet
[ -n "$root" ] || [ "$(id -u)" = 0 ] || { echo "run it with sudo" >&2; exit 1; }
if [ "${1:-}" = --remove ]; then
  rm -f "$conf" "$state/wall.jpg" "$state/.wall.jpg"
  rm -rf "$theme"
  [ ! -d "$state" ] || rmdir "$state"
  echo "removed: SDDM has its stock screen again"
  exit
fi
user=${SUDO_USER:-$(id -un)}
[ "$user" != root ] || { echo "run it with sudo from your own account" >&2; exit 1; }
fonts=$(getent passwd "$user" | cut -d: -f6)/.local/share/fonts
# SDDM's user can't read the home folder. The fonts aren't in the repository: they come from there
set -- "$fonts/tacet/TacetSerif-Medium.ttf" "$fonts/tacet/TacetSerifDisplay-Regular.ttf" "$fonts/SF/SF-Pro-Text-Regular.otf" "$fonts/SF/SF-Pro-Text-Medium.otf"
for f; do [ -f "$f" ] || { echo "missing font: $f" >&2; exit 1; }; done
install -d -m755 "$theme/fonts"
install -m644 Main.qml metadata.desktop theme.conf "$theme/"
install -m644 "$@" "$theme/fonts/"
# the user's own, so a new wallpaper gets there without root
if [ -n "$root" ]; then
  install -d -m755 "$state"
  TACET_LOGIN_DIR=$state ./wallpaper.sh
else
  install -d -m755 -o "$user" -g "$(id -gn "$user")" "$state"
  runuser -u "$user" -- env HOME="$(getent passwd "$user" | cut -d: -f6)" ./wallpaper.sh
fi
# last: SDDM only turns to a theme that is all there
install -Dm644 sddm.conf "$conf"
echo "installed: SDDM shows it after the next log out"
