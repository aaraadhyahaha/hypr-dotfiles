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
hover "$LX" $((LY + 194)); shot hover
ptr "move 4 $((H - 4)) 6"; pause 200
keys fi; pause 400; shot results
keys -k Down -k Down; pause 250; shot selected
clear_field; keys todoist; pause 400; shot one
clear_field; keys e; pause 400
for i in 1 2 3 4 5 6 7 8 9 10; do keys -k Down; done; pause 300; shot overflow
clear_field; keys zzqxv; pause 400; shot empty
clear_field
keys "a very long query that keeps going well past the width of the field"; pause 400; shot long-query
clear_field; keys "=12*7"; pause 800; shot calc
clear_field; keys "12*)("; pause 800; shot calc-error
clear_field; keys -k BackSpace; keys "vol 30"; pause 400; shot action
reopen; keys ":smile"; pause 400; shot mode-emoji
reopen; keys ">echo hi"; pause 400; shot mode-shell
reopen; region; keys "/"; pause 900; region_of launcher 16; shot files
keys readme; pause 900; keys -k Down; pause 500; shot files-query
rec close 600 esc
region
