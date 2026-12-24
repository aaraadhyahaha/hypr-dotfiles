#!/bin/sh
# Try the menu bar in the real session, from this checkout, without touching ~/.config.
#   scripts/menubar-try.sh          the live shell stops, this checkout's starts
#   scripts/menubar-try.sh back     the usual shell again (logging out does the same)
#   scripts/menubar-try.sh rules    only the Hyprland rules (for the lab)
set -eu
here=$(cd "$(dirname "$0")/.." && pwd)
rules() {
  # this branch's own layer rules, its keyboard bind, and a plain stand-in for what binds.lua adds; a reload drops them
  grep 'name = "ags-menubar' "$here/../hypr/conf/shell.lua" | while IFS= read -r r; do hyprctl eval "$r" >/dev/null </dev/null; done
  hyprctl eval 'hl.bind("SUPER + SHIFT + M", hl.dsp.exec_cmd("ags request menubar toggle"))' >/dev/null
  hyprctl eval "if not keep_below_bar then dofile('$here/../hypr/conf/float_top.lua') end" >/dev/null
  hyprctl eval 'toggle_float = toggle_float or function(a) hl.dispatch(hl.dsp.window.float({ action = "toggle", window = "address:" .. a })) end' >/dev/null
}
stop() { ags quit >/dev/null 2>&1 || true; sleep 0.5; }
case "${1:-}" in
  rules) rules ;;
  back) stop; hyprctl reload >/dev/null; setsid "$HOME/.config/hypr/scripts/ags-run.sh" >/dev/null 2>&1 & ;;
  "") rules; stop; setsid ags run -d "$here" >"${XDG_RUNTIME_DIR:-/tmp}/menubar-try.log" 2>&1 & ;;
  *) sed -n '2,5p' "$0"; exit 2 ;;
esac
