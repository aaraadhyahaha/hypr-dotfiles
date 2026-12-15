# The Control Center over the user's own desktop widgets (a widget under the column makes it
# tinted), then the same desktop with no widgets (full glass).
# PIPEWIRE_REMOTE=$XDG_RUNTIME_DIR/pipewire-0 scripts/ui-shots/run.sh cc-widget -s 1.5 -w sequoia.jpg -l LABEL
ptr "move 4 $((H - 4)) 6"; pause 300
repo=$(ps -o args= -p "$(cat "$DOCKLAB_DIR/ags.pid")" | sed 's/.* -d //')
desk="$XDG_STATE_HOME/ags/desktop.json"
mkdir -p "$XDG_STATE_HOME/ags"
cp "$HOME/.local/state/ags/desktop.json" "$desk"
"$UI_LAB/shell.sh" "$repo" >/dev/null
pause 2500
region $((W - 560)) 0 560 "$((H < 760 ? H : 760))"
shot desktop
req toggle-cc; pause 1500; shot tinted
contrast tinted 281 87 34 13; contrast tinted 281 102 40 12; contrast tinted 244 503 21 21
esc; pause 400
jq '.widgets = []' "$HOME/.local/state/ags/desktop.json" >"$desk"
"$UI_LAB/shell.sh" "$repo" >/dev/null
pause 2500
req toggle-cc; pause 1500; shot full
esc
cp "$DOCKLAB_DIR/ags.log" "$UI_OUT/ags.log" 2>/dev/null || :
