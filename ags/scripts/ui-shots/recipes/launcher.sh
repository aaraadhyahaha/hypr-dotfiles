# launcher (FEATURE_MAP `launcher`): every state in docs/ui-review/launcher/brief.md
# open once to learn its rect: recordings of a small region keep up with 60fps, full-screen ones don't
clear_field() { keys -M ctrl -k a -m ctrl -k BackSpace; }
reopen() { esc; req toggle-launcher; pause 700; }
req toggle-launcher; pause 900; region_of launcher 16; esc
rec open 900 req toggle-launcher
shot rest
# placeholder, footer label and footer key
contrast rest 83 38 100 18; contrast rest 458 460 30 14; contrast rest 500 461 12 12
# hover the third row: the layer's own rect, not the padded region
LX=$(hyprctl layers -j | jq '[.[].levels[][] | select(.namespace == "launcher")][0] | .x + .w / 2 | floor')
LY=$(hyprctl layers -j | jq '[.[].levels[][] | select(.namespace == "launcher")][0] | .y | floor')
hover "$LX" $((LY + 194)) check || :; shot hover
ptr "move 4 $((H - 4)) 6"; pause 200
keys fi; settle; shot results
# row subtitles: the selected row (Firefox) and a plain one (Files); rects from the scale-1 shot
contrast results 80 104 145 16; contrast results 80 158 150 16
# row titles: selected and plain
contrast results 82 87 54 16; contrast results 82 141 40 16
keys -k Down -k Down; settle; shot selected
clear_field; keys todoist; settle; shot one
clear_field; keys e; pause 400
for i in 1 2 3 4 5 6 7 8 9 10; do keys -k Down; done; settle; shot overflow
clear_field; keys zzqxv; settle; shot empty
contrast empty 82 94 186 16; contrast empty 448 141 40 14
clear_field
keys "a very long query that keeps going well past the width of the field"; settle; shot long-query
clear_field; keys "=12*7"; settle; shot calc
contrast calc 82 105 30 15
clear_field; keys "12*)("; settle; shot calc-error
contrast calc-error 82 105 32 15
clear_field; keys -k BackSpace; keys "vol 30"; settle; shot action
contrast action 82 104 96 15
reopen; keys ":smile"; settle; shot mode-emoji
reopen; keys ">echo hi"; settle; shot mode-shell
reopen; region; keys "/"; settle 900; region_of launcher 16; shot files
# the empty pane's hint and the preview placeholder
contrast files 180 147 190 16; contrast files 618 281 148 16
# its placeholder, mode tab and empty-pane title
contrast files 126 38 92 18; contrast files 80 39 28 16; contrast files 224 131 104 17
keys readme; settle 900; keys -k Down; settle; shot files-query
# paths (plain, selected), preview text, meta and path, footer label
contrast files-query 82 105 60 15; contrast files-query 82 160 66 14
contrast files-query 559 98 100 13; contrast files-query 547 390 118 15; contrast files-query 547 424 80 14
contrast files-query 619 459 78 14
rec close 600 esc
expect_layer esc-closes gone launcher
region
# keyboard path (P7): open, type, Enter acts and closes. A calculation only copies, inside the lab
req toggle-launcher; pause 700; expect_layer opens up launcher
keys "=12*7"; settle; keys -k Return; pause 900; expect_layer enter-acts gone launcher
# interrupted motion (P4): open, close and open again before each finishes
flick() { req toggle-launcher; pause 120; req toggle-launcher; pause 120; req toggle-launcher; }
rec interrupt 900 flick
expect_layer interrupt-ends-open up launcher
esc; pause 400; expect_layer esc-after-interrupt gone launcher
