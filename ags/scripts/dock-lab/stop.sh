#!/bin/sh
# Stop the dock lab (only the processes it started) and remove its runtime dir.
lab=/run/user/$(id -u)/dl
# the lab shell, if started with its pid recorded (never `ags quit` from an unsourced shell)
[ -s "$lab/ags.pid" ] && kill -- -"$(cat "$lab/ags.pid")" 2>/dev/null
[ -s "$lab/pid" ] && kill -- -"$(cat "$lab/pid")" 2>/dev/null
sleep 0.5
rm -rf "$lab"
rm -f "${XDG_CONFIG_HOME:-$HOME/.config}/dconf/dllab"
