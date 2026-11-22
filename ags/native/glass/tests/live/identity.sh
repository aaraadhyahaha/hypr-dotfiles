#!/bin/sh
# Identity test: with every optic off (thickness, tint, specular, shadow, edge shade, chroma,
# squish = 0) a grim capture of the bar must equal a capture with the glass hidden, pixel for
# pixel, and that capture must equal glass-wallprep's file: the wallpaper mapping is exact.
# Bar content is hidden in both captures so only glass vs wallpaper is compared.
# Needs a running AGS with gi://Glass. Captures go to $XDG_RUNTIME_DIR/glass-identity/.
set -eu
here="$(cd "$(dirname "$0")" && pwd)"
out="${XDG_RUNTIME_DIR:-/tmp}/glass-identity"; mkdir -p "$out"
out_name="${1:-eDP-1}"
restore() { ags request glass show >/dev/null; ags request glass reset >/dev/null; ags request glass content on >/dev/null; }
trap restore EXIT
ags request glass content off >/dev/null
ags request glass identity >/dev/null
sleep 0.5
grim -o "$out_name" -t ppm "$out/glass.ppm"
ags request glass hide >/dev/null
sleep 0.5
grim -o "$out_name" -t ppm "$out/hidden.ppm"
python3 "$here/compare.py" "$out/glass.ppm" "$out/hidden.ppm" 60 "$HOME/.cache/ags-glass/$out_name.glw"
