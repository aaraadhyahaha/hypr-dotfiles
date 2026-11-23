#!/bin/sh
# capture-presets.sh OUTDIR: bar captures (1920x60) for every preset on the real wallpaper, aerial_beach.jpg and the stripes test wallpaper, plus stats-<bg>.json; puts the real wallpaper back. Uses awww img directly (no matugen re-theme / AGS restart).
set -eu
out="$1"; mkdir -p "$out"
real="$(cat ~/.cache/last_wall)"
[ -f "$out/testwall.png" ] || ~/.config/ags/native/glass/tests/live/testwall.sh "$out/testwall.png"
presets="clear balanced frosted-light bold-rim"
for bg in real:"$real" light:"$HOME/Pictures/Wallpapers/aerial_beach.jpg" stripes:"$out/testwall.png"; do
  name="${bg%%:*}"; img="${bg#*:}"
  awww img --transition-type none "$img"
  sleep 3.2 # backdrop.ts waits out the transition time from awww's cache write
  for p in $presets; do
    ags request glass preset "$p" >/dev/null
    sleep 0.5
    grim -o eDP-1 "$out/full.png"
    magick "$out/full.png" -crop 1920x60+0+0 +repage "$out/$p-$name.png"
  done
  ags request glass preset balanced >/dev/null; sleep 0.3; ags request glass stats > "$out/stats-$name.json"
done
awww img --transition-type none "$real"
