#!/bin/sh
# Start the dock lab. Usage: start.sh [--visible] [scale]   then:  . <this dir>/env.sh
# The nested compositor's window is parked on a hidden special workspace: nothing on the
# user's screen changes and the user's cursor, keyboard and workspaces are never touched.
# --visible leaves it as an ordinary window so a person can try the dock with their own mouse.
# It opens on the user's screen: ask them first.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
visible=0
[ "${1:-}" = --visible ] && { visible=1; shift; }
hypr=${DOCKLAB_HYPR:-$(cd "$here/../../../hypr" && pwd)} # <checkout>/ags/scripts/dock-lab → <checkout>/hypr
lab=/run/user/$(id -u)/dl # short on purpose: Hyprland's socket path must stay under 108 bytes
[ -e "$lab/session.env" ] && { echo "lab already running ($lab); run stop.sh first" >&2; exit 1; }
mkdir -p "$lab/run" "$lab/state" "$lab/cache" "$lab/data"
chmod 700 "$lab/run"
# isolated data home (trash tests must never see the real Trash), with the icons and fonts linked in
for d in icons fonts applications; do ln -sfn "$HOME/.local/share/$d" "$lab/data/$d"; done
# isolated dconf: a throwaway copy of the user's database (the name is a D-Bus path: no hyphens)
conf=${XDG_CONFIG_HOME:-$HOME/.config}
[ ! -f "$conf/dconf/user" ] || cp "$conf/dconf/user" "$conf/dconf/dllab"
echo user-db:dllab >"$lab/dconf-profile"

[ $visible = 1 ] || hyprctl eval 'hl.window_rule({ name = "docklab", match = { class = "^aquamarine$" }, workspace = "special:docklab silent", no_initial_focus = true })' >/dev/null
host="$XDG_RUNTIME_DIR/$WAYLAND_DISPLAY"
env -u HYPRLAND_INSTANCE_SIGNATURE -u DBUS_SESSION_BUS_ADDRESS \
  XDG_RUNTIME_DIR="$lab/run" WAYLAND_DISPLAY="$host" XDG_STATE_HOME="$lab/state" XDG_CACHE_HOME="$lab/cache" \
  XDG_DATA_HOME="$lab/data" DCONF_PROFILE="$lab/dconf-profile" GTK_A11Y=none DOCKLAB_DIR="$lab" DOCKLAB_SCALE="${1:-1}" DOCKLAB_HYPR="$hypr" DOCKLAB_VISIBLE=$visible \
  setsid Hyprland -c "$here/lab.lua" >"$lab/hyprland.log" 2>&1 &
echo $! >"$lab/pid"

i=0
until [ -s "$lab/session.env" ]; do
  i=$((i + 1)); [ $i -gt 100 ] && { echo "lab did not start; see $lab/hyprland.log" >&2; exit 1; }
  sleep 0.1
done
if [ $visible = 1 ]; then
  # the hidden-mode rule above stays in the host session, so bring this window back to the user
  win=$(hyprctl clients -j | jq -r --argjson p "$(cat "$lab/pid")" '.[] | select(.pid == $p) | .address')
  ws=$(hyprctl activeworkspace -j | jq .id)
  [ -n "$win" ] && hyprctl dispatch "hl.dsp.window.move({ workspace = $ws, follow = false, window = \"address:$win\" })" >/dev/null
fi
. "$here/env.sh"
if [ $visible = 0 ]; then
  hyprctl output create headless >/dev/null
  sleep 0.5
  hyprctl eval 'hl.monitor({ output = "WAYLAND-1", disabled = true })' >/dev/null
  sleep 0.5
fi
echo "lab up: $(hyprctl monitors -j | jq -r '.[] | "\(.name) \(.width)x\(.height) scale \(.scale)"')"
