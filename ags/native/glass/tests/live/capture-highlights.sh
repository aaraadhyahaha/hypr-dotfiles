#!/bin/sh
# capture-highlights.sh OUTDIR TAG: one 1920x60 bar capture per highlight state, named
# <state>-<TAG>.png: rest (active workspace pip), caffeine (on), hover (power button),
# datemenu (open), cc (open). Works with the glass on or off (bar-debug is in app.ts).
# Caffeine is put back the way it was.
set -eu
out="$1"; tag="$2"; mkdir -p "$out"
shot() { sleep "${2:-0.6}"; grim -o eDP-1 "$out/full.png"; magick "$out/full.png" -crop 1920x60+0+0 +repage "$out/$1-$tag.png"; }
was_awake=0; pgrep -x hypridle >/dev/null || was_awake=1
ags request bar-debug caffeine off >/dev/null; sleep 0.4
shot rest
ags request bar-debug caffeine on >/dev/null; shot caffeine
ags request bar-debug caffeine off >/dev/null
ags request bar-debug hover power on >/dev/null; shot hover
ags request bar-debug hover power off >/dev/null
ags request toggle-datemenu >/dev/null; shot datemenu 0.8; ags request toggle-datemenu >/dev/null; sleep 0.5
ags request toggle-cc >/dev/null; shot cc 0.8; ags request toggle-cc >/dev/null; sleep 0.5
[ "$was_awake" = 1 ] && ags request bar-debug caffeine on >/dev/null
rm -f "$out/full.png"
