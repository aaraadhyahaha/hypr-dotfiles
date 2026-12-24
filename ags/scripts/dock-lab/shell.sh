#!/bin/sh
# (Re)start or stop the shell INSIDE the lab. Usage: shell.sh [repo-dir]  |  shell.sh stop
# Stops only the lab's own process group; the user's live shell is never touched.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
[ -d "/run/user/$(id -u)/dl/run/hypr" ] || { echo "lab not running; run start.sh" >&2; exit 1; }
. "$here/env.sh"
pidfile="$DOCKLAB_DIR/ags.pid"
if [ -s "$pidfile" ]; then
  kill -- -"$(cat "$pidfile")" 2>/dev/null || true
  rm -f "$pidfile"
  sleep 0.7
fi
[ "${1:-}" = stop ] && exit 0
repo=${1:-$(cd "$here/../.." && pwd)}
PATH="$here/guard:$PATH" setsid ags run -d "$repo" >"$DOCKLAB_DIR/ags.log" 2>&1 &
echo $! >"$pidfile"
i=0
# ready = it answers requests and its bar is on screen
until [ "$(ags request dock-lab-ping 2>/dev/null)" = "unknown request" ] && hyprctl layers -j | grep -qE '"namespace": "(bar|menubar)"'; do
  i=$((i + 1))
  [ $i -gt 100 ] && { echo "shell did not come up; see $DOCKLAB_DIR/ags.log" >&2; tail -20 "$DOCKLAB_DIR/ags.log" >&2; exit 1; }
  sleep 0.2
done
echo "shell up from $repo (log: $DOCKLAB_DIR/ags.log)"
