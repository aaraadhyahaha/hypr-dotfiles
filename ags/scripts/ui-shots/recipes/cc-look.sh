# Control Center look check: rest, media, and over a window (bar popups without blur xray, as glass needs).
# PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc-look -s 1.5 -w sequoia.jpg -l LABEL
hyprctl eval 'hl.layer_rule({ name = "lab-cc-noxray", match = { namespace = "^bar$" }, xray = false })' >/dev/null
region $((W - 420)) 0 420 "$((H < 760 ? H : 760))"
req toggle-cc; pause 1200; shot rest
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
