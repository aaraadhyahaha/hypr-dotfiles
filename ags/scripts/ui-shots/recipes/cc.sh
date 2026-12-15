# Control Center (FEATURE_MAP `cc.*`): every state in docs/ui-review/cc/brief.md
#
# Run with the real PipeWire socket so volume and mic read true (nothing here writes to it):
#   PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc
# NEVER click a toggle, slider, theme segment, lock or power: they act on the real system. Only the
# panel chevrons are clicked, and the keyboard check never presses Enter.
#
# Click targets are logical px from the output's top-right corner: "dx y". Update them with the layout.
: "${CC_WIFI:=257 101}" "${CC_BT:=253 183}" "${CC_AUDIO:=54 441}" "${CC_TILE:=224 595}" "${CC_HALF:=257 101}" "${CC_ON:=60 265}"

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

# park the pointer: the last case leaves it on a button, whose tooltip lands in the shots
ptr "move 4 $((H - 4)) 6"
pause 600
column "$UI_OUT/.closed.png"
panel_region
rec open 900 req toggle-cc
pause 800
shot rest
# the Bluetooth sub line; the capture glyph
contrast rest 141 184 17 12; contrast rest 267 503 21 21
# Wi-Fi title and sub, a two-line title, the player's text, the slider titles
contrast rest 141 87 34 13; contrast rest 141 102 40 12; contrast rest 141 251 34 13
contrast rest 253 160 70 14; contrast rest 94 322 45 13; contrast rest 94 405 37 13
# glyphs (3:1): airplane and grayscale (the brightest backdrop), the blue glyph on an on-state
contrast rest 104 503 21 21; contrast rest 99 579 31 31; contrast rest 349 255 22 21
contrast rest 207 93 12 16; contrast rest 207 175 12 16 # the capsules' chevrons (3:1)

# an off capsule: DND is the one toggle the lab owns (its dconf is a throwaway copy)
dnd=$(gsettings get io.astal.notifd dont-disturb)
gsettings set io.astal.notifd dont-disturb false; pause 600; shot dnd-off
gsettings set io.astal.notifd dont-disturb true; pause 600; shot dnd-on
gsettings set io.astal.notifd dont-disturb "$dnd"; pause 400

hover $(at $CC_TILE); shot hover-tile
contrast hover-tile 186 585 21 21
hover $(at $CC_HALF); shot hover-half
hover $(at $CC_ON); shot hover-on
ptr "move 4 $((H - 4)) 6"; pause 300

player "Dark Bird Is Home and Other Very Long Song Titles" "The Tallest Man On Earth" "$cover"
shot media
contrast media 254 146 128 14; contrast media 254 162 128 13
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
contrast panel-wifi 116 151 90 13
reopen; ptr "move $(at $CC_BT) 6; sleep 150; click; sleep 1500"; shot panel-bt
contrast panel-bt 116 151 35 13
reopen; ptr "move $(at $CC_AUDIO) 6; sleep 150; click; sleep 900"; shot panel-audio
contrast panel-audio 88 112 42 14; contrast panel-audio 88 462 72 14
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
ptr "move 4 $((H - 4)) 6"
pause 2000
req toggle-cc; pause 900; shot over-window
contrast over-window 141 87 34 13; contrast over-window 141 102 40 12; contrast over-window 104 503 21 21
esc
hyprctl clients -j | jq -r '.[] | select(.class == "kitty") | .pid' | while read -r p; do kill "$p" 2>/dev/null || :; done
region
cp "$DOCKLAB_DIR/ags.log" "$UI_OUT/ags.log" 2>/dev/null || :
