# Helpers for ui-shots recipes. Sourced inside the lab environment (run.sh does it).
# A recipe is a sh file that opens a surface, puts it in each state and calls `shot` per state.
#
#   req ARGS…           ags request ARGS (toggle-launcher, toggle-datemenu, …)
#   pause MS
#   region X Y W H      limit later shots/recordings to a logical rect; `region` alone clears it
#   region_of NS [PAD]  region = the layer with namespace NS (plus PAD px), e.g. region_of launcher 16
#   shot NAME           PNG of the output (or region) → NAME.png
#   ptr 'CMDS'          virtual pointer: 'move X Y [STEPS]; click; sleep MS; down; up; scroll DY'
#   hover X Y           move the pointer there and let the hover settle
#   keys ARGS…          wtype ARGS (keys hello / keys -k Escape / keys -M ctrl -k a -m ctrl)
#   esc                 Escape
#   rec NAME MS CMD…    record CMD and MS after it; writes NAME.strip.png (frames in a grid) + NAME/ frames
#
# Rules: never click the Control Center's toggles, the power menu or caffeine (system services are
# the real ones). Launch only harmless apps. Leave the shell as you found it: close what you open.

W=$(hyprctl monitors -j | jq '.[0].width / .[0].scale | floor')
H=$(hyprctl monitors -j | jq '.[0].height / .[0].scale | floor')
SCALE=$(hyprctl monitors -j | jq -r '.[0].scale')
OUTPUT=$(hyprctl monitors -j | jq -r '.[0].name')
GEOM=""

req() { ags request "$@" >/dev/null; }
pause() { sleep "$(awk "BEGIN { print $1 / 1000 }")"; }
region() { if [ $# -eq 4 ]; then GEOM="$1,$2 ${3}x$4"; else GEOM=""; fi; }
region_of() {
  GEOM=$(hyprctl layers -j | jq -r --arg ns "$1" --argjson p "${2:-0}" '
    [.[].levels[][] | select(.namespace == $ns)][0] // empty
    | "\(.x - $p),\(.y - $p) \(.w + 2 * $p)x\(.h + 2 * $p)"')
  [ -n "$GEOM" ] || echo "region_of: no layer '$1'" >&2
}
shot() {
  if [ -n "$GEOM" ]; then grim -g "$GEOM" "$UI_OUT/$1.png"
  else grim -o "$OUTPUT" "$UI_OUT/$1.png"; fi
}
ptr() { python3 -I "$UI_LAB/vpointer.py" "$W" "$H" "$1"; }
hover() { ptr "move $1 $2 10; sleep 250"; }
keys() { wtype "$@"; }
esc() { wtype -k Escape; pause 400; }
rec() {
  n=$1 ms=$2; shift 2
  f="$UI_OUT/$n.mkv"
  # lossless (so unchanged frames are identical and get dropped from the strip), real 60fps timestamps
  t0=$(date +%s%N)
  if [ -n "$GEOM" ]; then set -- -g "$GEOM" -- "$@"; else set -- -o "$OUTPUT" -- "$@"; fi
  wf-recorder "$1" "$2" -c libx264rgb -p crf=0 -p preset=ultrafast -B 60 -f "$f" -y >/dev/null 2>&1 &
  rp=$!
  pause 600
  t1=$(date +%s%N)
  shift 3
  "$@"
  pause "$ms"
  kill -INT $rp; wait $rp 2>/dev/null || true
  # cut from 50ms before the action: the file's time 0 is about when the recorder started
  ss=$(awk "BEGIN { s = ($t1 - $t0) / 1e9 - 0.05; print (s < 0 ? 0 : s) }")
  mkdir -p "$UI_OUT/$n"
  # full-size frames at 60fps for 1:1 checks; the strip drops repeated frames and shows each at 480px
  ffmpeg -loglevel error -ss "$ss" -i "$f" -vf fps=60 "$UI_OUT/$n/%03d.png"
  ffmpeg -loglevel error -ss "$ss" -i "$f" -vf "fps=60,mpdecimate=hi=1:lo=1:frac=0,scale='min(480,iw)':-1" -fps_mode vfr "$UI_OUT/$n/s%03d.png"
  magick montage "$UI_OUT/$n"/s*.png -tile 6x -geometry '+2+2' -background '#202020' "$UI_OUT/$n.strip.png" || true
  rm -f "$UI_OUT/$n"/s*.png "$f"
}
