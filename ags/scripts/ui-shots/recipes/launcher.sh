# launcher (FEATURE_MAP `launcher`): every state in docs/ui-review/launcher/brief.md
# open once to learn its rect: recordings of a small region keep up with 60fps, full-screen ones don't
clear_field() { keys -M ctrl -k a -m ctrl -k BackSpace; }
reopen() { esc; req toggle-launcher; pause 700; }
req toggle-launcher; pause 900; region_of launcher 16; esc
rec open 900 req toggle-launcher
shot rest
# hover the third row: the layer's own rect, not the padded region
LX=$(hyprctl layers -j | jq '[.[].levels[][] | select(.namespace == "launcher")][0] | .x + .w / 2 | floor')
LY=$(hyprctl layers -j | jq '[.[].levels[][] | select(.namespace == "launcher")][0] | .y | floor')
hover "$LX" $((LY + 194)) check || :; shot hover
ptr "move 4 $((H - 4)) 6"; pause 200
keys fi; settle; shot results
# row subtitles: the selected row (Firefox) and a plain one (Files); rects from the scale-1 shot
contrast results 80 104 145 16; contrast results 80 158 150 16
keys -k Down -k Down; settle; shot selected
clear_field; keys todoist; settle; shot one
clear_field; keys e; pause 400
for i in 1 2 3 4 5 6 7 8 9 10; do keys -k Down; done; settle; shot overflow
clear_field; keys zzqxv; settle; shot empty
clear_field
keys "a very long query that keeps going well past the width of the field"; settle; shot long-query
clear_field; keys "=12*7"; settle; shot calc
clear_field; keys "12*)("; settle; shot calc-error
clear_field; keys -k BackSpace; keys "vol 30"; settle; shot action
reopen; keys ":smile"; settle; shot mode-emoji
reopen; keys ">echo hi"; settle; shot mode-shell
reopen; region; keys "/"; settle 900; region_of launcher 16; shot files
# the empty pane's hint and the preview placeholder
contrast files 180 147 190 16; contrast files 618 281 148 16
keys readme; settle 900; keys -k Down; settle; shot files-query
rec close 600 esc
region
