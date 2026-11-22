#!/bin/sh
# Pixel-exactness live check for Glass.Area at bar geometry (1600x50 logical).
# Shows a test layer surface over the top of the screen for ~1.5 s (no focus,
# no workspace switch), captures eDP-1 with grim, compares to the pattern.
# Pass: "mismatched 0" for each band. Needs the test-pattern shader in
# glass-area.c (FRAG_SRC); once the real shader replaces it, this check needs
# a pattern mode or it will (correctly) report mismatches.
set -eu
here="$(dirname "$0")"
out="${XDG_RUNTIME_DIR:-/tmp}/glass-smoke"; mkdir -p "$out"
export GDK_WAYLAND_DISABLE=ext_background_effect_manager_v1
export GI_TYPELIB_PATH="$HOME/.local/lib/girepository-1.0${GI_TYPELIB_PATH:+:$GI_TYPELIB_PATH}"
export LD_LIBRARY_PATH="$HOME/.local/lib${LD_LIBRARY_PATH:+:$LD_LIBRARY_PATH}"
export LD_PRELOAD=/usr/lib/libgtk4-layer-shell.so
echo "== Glass.Area alone, 1600x50 logical"
gjs "$here/smoke.js" 50 "$out/alone.ppm"
python3 "$here/check.py" "$out/alone.ppm" "GlassArea"
echo "== Picture (rows 0-59) + Glass.Area (rows 60-119) in one surface"
gjs "$here/smoke_both.js" "$out/both.ppm"
python3 "$here/check.py" "$out/both.ppm" "Picture" "GlassArea"
