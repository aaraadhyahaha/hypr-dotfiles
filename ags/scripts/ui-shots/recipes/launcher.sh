# launcher (FEATURE_MAP `launcher`): open/close motion, rest, results, selection, empty, long query, calc
# open once to learn its rect: recordings of a small region keep up with 60fps, full-screen ones don't
req toggle-launcher; pause 900; region_of launcher 16; esc
rec open 900 req toggle-launcher
shot rest
keys fi; pause 400; shot results
keys -k Down -k Down; pause 250; shot selected
keys -M ctrl -k a -m ctrl -k BackSpace; keys zzqxv; pause 400; shot empty
keys -M ctrl -k a -m ctrl -k BackSpace
keys "a very long query that keeps going well past the width of the field"; pause 400; shot long-query
keys -M ctrl -k a -m ctrl -k BackSpace; keys "=12*7"; pause 400; shot calc
rec close 600 esc
region
