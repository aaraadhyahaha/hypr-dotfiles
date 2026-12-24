function fish_greeting --description "Tacet's mark and a few stats, once per kitty window"
    # tabs and splits start clean, and so does a fish inside this one
    test "$KITTY_WINDOW_ID" = 1; and not set -q TACET_GREETED; or return
    set -gx TACET_GREETED 1
    test $COLUMNS -ge 50 -a $LINES -ge 12; or return
    command -q fastfetch; and fastfetch
end
