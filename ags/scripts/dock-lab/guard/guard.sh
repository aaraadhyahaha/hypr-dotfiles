#!/bin/sh
# First in the lab shell's PATH under each name linked to it: commands that would change the real machine
# (the lab shares its radios, power and backlight) are logged and not run. Reading still works.
name=${0##*/}
case "$name $*" in
  "powerprofilesctl get"|"powerprofilesctl list"|"brightnessctl -m") ;;
  *) echo "lab guard: not run: $name $*" >&2
     echo "$name $*" >>"${DOCKLAB_DIR:-/tmp}/guard.log"
     exit 0 ;;
esac
self=$(dirname "$(readlink -f "$0")")
PATH=$(printf %s "$PATH" | tr ':' '\n' | grep -vxF "$self" | paste -sd:)
exec "$name" "$@"
