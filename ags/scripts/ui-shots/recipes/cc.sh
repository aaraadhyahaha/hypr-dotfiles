# Control Center (FEATURE_MAP `cc.*`): every state in docs/ui-review/cc/brief.md
#
# Run with the real PipeWire socket so volume and mic read true (nothing here writes to it):
#   PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc
# NEVER click a toggle, slider, theme segment, lock or power: they act on the real system. Only the
# panel chevrons are clicked, and the keyboard check never presses Enter.
#
# Click targets are logical px from the output's top-right corner: "dx y". Update them with the layout.
: "${CC_WIFI:=232 153}" "${CC_BT:=44 153}" "${CC_AUDIO:=44 371}" "${CC_TILE:=327 224}" "${CC_HALF:=300 153}"

at() { echo "$((W - $1)) $2"; }
panel_region() { region $((W - 420)) 0 420 "$((H < 760 ? H : 760))"; }
# the popover is a popup, not a layer: compare the column under the bar with its closed picture
column() { grim -g "$((W - 420)),60 420x440" "$1"; }
expect_popup() {
  column "$UI_OUT/.now.png"
  got=up
  [ "$(magick compare -metric AE -fuzz 8% "$UI_OUT/.closed.png" "$UI_OUT/.now.png" null: 2>&1 | cut -d' ' -f1 | cut -d. -f1)" -lt 2000 ] && got=gone
  res=pass; [ "$got" = "$2" ] || res=FAIL
  echo "$res $1: popover $got, wanted $2" | tee -a "$UI_OUT/behaviour.txt"
}
reopen() { esc; pause 300; req toggle-cc; pause 900; }
player() { python3 -I "$UI_HERE/fake-mpris.py" "$@" >/dev/null 2>&1 & pp=$!; pause 900; }
stop_player() { kill "$pp" 2>/dev/null || :; pause 500; }

cover="$UI_OUT/.cover.png"
magick -size 256x256 gradient:'#e0563a-#5b2a86' -fill '#ffd27a' -draw 'circle 128,110 128,60' "$cover"

pause 600
column "$UI_OUT/.closed.png"
panel_region
rec open 900 req toggle-cc
pause 800
shot rest
# uptime, Wi-Fi sub, a tile's sub, a stat name, the footer
contrast rest 92 94 78 14; contrast rest 78 155 40 14; contrast rest 44 240 30 14
contrast rest 46 442 24 14; contrast rest 46 563 96 15

hover $(at $CC_TILE); shot hover-tile
hover $(at $CC_HALF); shot hover-half
ptr "move 4 $((H - 4)) 6"; pause 300

player "Dark Bird Is Home and Other Very Long Song Titles" "The Tallest Man On Earth" "$cover"
shot media
stop_player
player "Again Again" "Oh No Oh My"
shot media-noart
stop_player

rec close 600 esc
region
pause 400; expect_popup esc-closes gone

panel_region
req toggle-cc; pause 900; expect_popup opens up
keys -k Tab -k Tab -k Tab; pause 300; shot focus
esc; pause 400; expect_popup esc-from-focus gone

req toggle-cc; pause 900
ptr "move $(at $CC_WIFI) 6; sleep 150; click; sleep 2500"; shot panel-wifi
reopen; ptr "move $(at $CC_BT) 6; sleep 150; click; sleep 1500"; shot panel-bt
reopen; ptr "move $(at $CC_AUDIO) 6; sleep 150; click; sleep 900"; shot panel-audio
esc; pause 500

# interrupted motion (P4): open, close and open again before each finishes
flick() { req toggle-cc; pause 120; req toggle-cc; pause 120; req toggle-cc; }
rec interrupt 900 flick
pause 500; expect_popup interrupt-ends-open up
esc; pause 500; expect_popup esc-after-interrupt gone

# over a window: a terminal full of text behind the popover (the lab's Hyprland starts it, stop.sh ends it)
cat >"$UI_OUT/.term.sh" <<'TERM'
i=0
while [ $i -lt 60 ]; do
  echo "the quick brown fox jumps over the lazy dog, the quick brown fox jumps over the lazy dog, the quick brown fox"
  i=$((i + 1))
done
sleep 120
TERM
hyprctl eval "hl.exec_cmd('kitty --config NONE sh $UI_OUT/.term.sh')" >/dev/null
pause 2000
req toggle-cc; pause 900; shot over-window
esc
hyprctl clients -j | jq -r '.[] | select(.class == "kitty") | .pid' | while read -r p; do kill "$p" 2>/dev/null || :; done
region
