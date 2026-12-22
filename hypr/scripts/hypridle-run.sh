#!/bin/sh
# Start hypridle with the timers set in the Settings app (ags service/idle.ts writes them), or with
# hypr/hypridle.conf when none were set. exec keeps the process name, for pgrep and pkill.
conf="${XDG_STATE_HOME:-$HOME/.local/state}/ags/hypridle.conf"
[ -s "$conf" ] && exec hypridle -c "$conf"
exec hypridle
