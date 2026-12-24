#!/bin/sh
# Start hypridle with the timers set in the Settings app (ags service/idle.ts writes them), or with
# hypr/hypridle.conf when none were set. --awake: with no timers ("Keep awake"); locking still works.
# exec keeps the process name, for pgrep and pkill.
[ "${1:-}" = --awake ] && exec hypridle -c "${XDG_CONFIG_HOME:-$HOME/.config}/hypr/hypridle-awake.conf"
conf="${XDG_STATE_HOME:-$HOME/.local/state}/ags/hypridle.conf"
[ -s "$conf" ] && exec hypridle -c "$conf"
exec hypridle
