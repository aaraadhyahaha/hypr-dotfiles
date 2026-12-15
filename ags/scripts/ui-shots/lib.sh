# Helpers for ui-shots recipes. Sourced inside the lab environment (run.sh does it).
# A recipe is a sh file that opens a surface, puts it in each state and calls `shot` per state.
#
#   req ARGS…           ags request ARGS (toggle-launcher, toggle-datemenu, …)
#   pause MS
#   region X Y W H      limit later shots/recordings to a logical rect; `region` alone clears it
#   region_of NS [PAD]  region = the layer with namespace NS (plus PAD px), e.g. region_of launcher 16
#   shot NAME           PNG of the output (or region) → NAME.png
#   ptr 'CMDS'          virtual pointer: 'move X Y [STEPS]; click; sleep MS; down; up; scroll DY'
#   hover X Y [check]   approach, then land on X Y, and let the hover settle. With `check`, returns 1
#                       (and logs to $UI_OUT/warnings.txt) when nothing near X Y changed on screen
#   keys ARGS…          wtype ARGS (keys hello / keys -k Escape / keys -M ctrl -k a -m ctrl)
#   settle [MS]         wait after the last key (default 800) so async rows (calc, files) and the
#                       selection droplet finish: use it before every shot that follows typing
#   esc                 Escape
#   expect_layer NAME up|gone NS
#                       behaviour check: is the layer NS on screen? Appends pass/FAIL to $UI_OUT/behaviour.txt
#   contrast NAME X Y W H [BGX BGY]
#                       WCAG ratio of the text in a rect of shot NAME.png against its background.
#                       Logical px within the shot (read them off the scale-1 shot); BGX BGY = a
#                       background point, else the rect's median. Text = its darkest or lightest
#                       pixel, whichever contrasts more. Prints and appends to $UI_OUT/contrast.txt
#   rec NAME MS CMD…    record CMD and MS after it; writes NAME.strip.png (frames in a grid) + NAME/ frames.
#                       With UI_REC=0 (run.sh sets it in cases that skip motion) it only runs CMD and waits MS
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
# A pointer that jumps straight onto a target can get no usable motion: the launcher, for one, arms
# hover only after the pointer really moves inside it, and selects a row on `enter`. So approach from
# DY px away (above, then below on the retry), then land. `check` compares a box around the target.
hover() {
  x=$1 y=$2 dy=${HOVER_DY:-40}
  if [ "${3:-}" != check ]; then
    ptr "move $x $((y - dy)) 4; sleep 120; move $x $y 4; sleep 250"
    return 0
  fi
  box="$((x - 200)),$((y - 30)) 400x60"
  grim -g "$box" "$UI_OUT/.hover0.png"
  for from in $((y - dy)) $((y + dy)); do
    ptr "move $x $from 4; sleep 120; move $x $y 4; sleep 250"
    grim -g "$box" "$UI_OUT/.hover1.png"
    if ! cmp -s "$UI_OUT/.hover0.png" "$UI_OUT/.hover1.png"; then
      rm -f "$UI_OUT"/.hover?.png
      return 0
    fi
  done
  rm -f "$UI_OUT"/.hover?.png
  echo "hover $x $y: nothing changed" | tee -a "$UI_OUT/warnings.txt" >&2
  return 1
}
keys() { wtype "$@"; }
expect_layer() {
  got=$(hyprctl layers -j | jq -r --arg ns "$3" 'if any(.[].levels[][]; .namespace == $ns) then "up" else "gone" end')
  res=pass; [ "$got" = "$2" ] || res=FAIL
  echo "$res $1: $3 $got, wanted $2" | tee -a "$UI_OUT/behaviour.txt"
}
settle() { pause "${1:-800}"; }
contrast() {
  n=$1 f="$UI_OUT/$1.png" at="$2,$3 ${4}x$5"
  [ -f "$f" ] || { echo "contrast: no shot $n" >&2; return 1; }
  r=$(awk -v s="$SCALE" -v x="$2" -v y="$3" -v w="$4" -v h="$5" \
    'BEGIN { printf "%dx%d+%d+%d", w * s + 0.5, h * s + 0.5, x * s + 0.5, y * s + 0.5 }')
  bg=""
  [ $# -ge 7 ] && bg=$(awk -v s="$SCALE" -v x="$6" -v y="$7" \
    'BEGIN { printf "3x3+%d+%d", x * s - 0.5, y * s - 0.5 }')  # 3x3 around the point
  # WCAG 2 relative luminance, as in widget/bar/glass/glassModel.ts (lin, luminance, contrast)
  out=$( { magick "$f" -crop "$r" +repage -depth 8 rgb:- | base64 -w0; echo
           [ -z "$bg" ] || magick "$f" -crop "$bg" +repage -depth 8 rgb:- | base64 -w0; echo; } |
    python3 -I -c '
import base64, sys
rows = sys.stdin.read().split("\n")
px = lambda b: [tuple(b[i:i + 3]) for i in range(0, len(b) - 2, 3)]
lin = lambda c: c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
lum = lambda p: 0.2126 * lin(p[0] / 255) + 0.7152 * lin(p[1] / 255) + 0.0722 * lin(p[2] / 255)
rect = sorted(px(base64.b64decode(rows[0])), key=lum)
if not rect: sys.exit("contrast: empty rect")
back = px(base64.b64decode(rows[1])) if len(rows) > 1 and rows[1] else []
b = sum(map(lum, back)) / len(back) if back else lum(rect[len(rect) // 2])
# the ink is whichever extreme stands out more: glass keeps white text on mid backgrounds, where
# a fixed light/dark threshold would pick the darkest background pixel as the text
ratio = lambda y: (max(y, b) + 0.05) / (min(y, b) + 0.05)
ink = max((rect[0], rect[-1]), key=lambda p: ratio(lum(p)))
t = lum(ink)
print("%.2f #%02x%02x%02x on %.3f" % ((max(t, b) + 0.05) / (min(t, b) + 0.05), *ink, b))
') || return 1
  set -- $out
  echo "$n $at $1" >>"$UI_OUT/contrast.txt"
  echo "contrast $n $at: $1 (ink $2, background luminance $4)"
}
esc() { wtype -k Escape; pause 400; }
rec() {
  n=$1 ms=$2; shift 2
  if [ "${UI_REC:-1}" = 0 ]; then "$@"; pause "$ms"; return; fi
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
  # one decode, two outputs: full-size frames at 60fps for 1:1 checks (light compression: it's speed
  # that matters, they're scratch), and the strip's frames, with repeats dropped and each at 480px
  ffmpeg -loglevel error -ss "$ss" -i "$f" -filter_complex \
    "[0:v]fps=60,split=2[full][s];[s]mpdecimate=hi=1:lo=1:frac=0,scale='min(480,iw)':-1[strip]" \
    -map '[full]' -compression_level 1 "$UI_OUT/$n/%03d.png" \
    -map '[strip]' -fps_mode vfr "$UI_OUT/$n/s%03d.png"
  magick montage "$UI_OUT/$n"/s*.png -tile 6x -geometry '+2+2' -background '#202020' "$UI_OUT/$n.strip.png" || true
  rm -f "$UI_OUT/$n"/s*.png "$f"
}
