# The Control Center over the user's own desktop widgets: full glass, then tinted glass.
# The tinted case is forced by a tiny floating window inside the column, below the modules.
ptr "move 4 $((H - 4)) 6"; pause 300
repo=$(ps -o args= -p "$(cat "$DOCKLAB_DIR/ags.pid")" | sed 's/.* -d //')
mkdir -p "$XDG_STATE_HOME/ags"
cp "$HOME/.local/state/ags/desktop.json" "$XDG_STATE_HOME/ags/desktop.json"
"$UI_LAB/shell.sh" "$repo" >/dev/null
pause 2500
region $((W - 560)) 0 560 "$((H < 760 ? H : 760))"
shot desktop
req toggle-cc; pause 1500; shot full
esc; pause 400
hyprctl eval "hl.window_rule({ name = \"lab-tiny\", match = { class = \"^labtiny$\" }, float = true, size = \"40 30\", move = \"$((W - 370)) 610\" })" >/dev/null
hyprctl eval 'hl.exec_cmd("kitty --config NONE --class labtiny sleep 60")' >/dev/null
pause 2000
hyprctl clients -j | jq -c '.[] | {class, at, size, floating}' >"$UI_OUT/clients.txt"
req toggle-cc; pause 1500; shot tinted
esc
hyprctl clients -j | jq -r '.[] | select(.class == "labtiny") | .pid' | while read -r p; do kill "$p" 2>/dev/null || :; done
