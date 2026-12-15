# Control Center look check: rest, media, and over a window (bar popups without blur xray, as glass needs).
# PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc-look -s 1.5 -w sequoia.jpg -l LABEL
hyprctl eval 'hl.layer_rule({ name = "lab-cc-noxray", match = { namespace = "^bar$" }, xray = false })' >/dev/null
region $((W - 420)) 0 420 "$((H < 760 ? H : 760))"
ptr "move 4 $((H - 4)) 6"; pause 300
req toggle-cc; pause 1200; shot rest
# Wi-Fi title and sub, the slider titles, two round glyphs (3:1)
contrast rest 141 87 34 13; contrast rest 141 102 40 12; contrast rest 94 322 45 13
contrast rest 94 405 37 13; contrast rest 104 503 21 21; contrast rest 99 579 31 31
contrast rest 207 93 12 16 # the Wi-Fi chevron (3:1)
# each shape's rect and ink, and the shell's log, for diagnosis
ags request glass-surface stats >"$UI_OUT/stats.json"
cover="$UI_OUT/.cover.png"
magick -size 256x256 gradient:'#e0563a-#5b2a86' -fill '#ffd27a' -draw 'circle 128,110 128,60' "$cover"
python3 -I "$UI_HERE/fake-mpris.py" "Dark Bird Is Home" "The Tallest Man On Earth" "$cover" >/dev/null 2>&1 & pp=$!
pause 900; shot media
esc; pause 300
cat >"$UI_OUT/.term.sh" <<'TERM'
i=0
while [ $i -lt 60 ]; do
  echo "the quick brown fox jumps over the lazy dog, the quick brown fox jumps over the lazy dog, the quick brown fox"
  i=$((i + 1))
done
sleep 60
TERM
hyprctl eval "hl.exec_cmd('kitty --config NONE sh $UI_OUT/.term.sh')" >/dev/null
pause 2000
req toggle-cc; pause 1000; shot over-window
esc
kill $pp 2>/dev/null || :
hyprctl clients -j | jq -r '.[] | select(.class == "kitty") | .pid' | while read -r p; do kill "$p" 2>/dev/null || :; done
cp "$DOCKLAB_DIR/ags.log" "$UI_OUT/ags.log" 2>/dev/null || :
