-- Input: https://wiki.hypr.land/Configuring/Basics/Variables/#input

local prefs = require("conf.prefs")

hl.config({
    input = {
        kb_layout  = "us",
        kb_variant = "",
        kb_model   = "",
        kb_options = "",
        kb_rules   = "",

        follow_mouse = 1,
        -- Focus follows the mouse only across a window edge: a window picked from a dock preview (which leaves
        -- the cursor where it is) would otherwise lose focus at the first nudge.
        mouse_refocus = false,
        sensitivity  = prefs.number("pointerSpeed", 0.35), -- -1.0 to 1.0, 0 = unmodified

        touchpad = {
            natural_scroll       = prefs.bool("naturalScroll", true),
            disable_while_typing = true,
            clickfinger_behavior = true,
            -- Baseline for every app; per-app scroll_touchpad rules in rules.lua scale from this.
            scroll_factor        = 1.0,
        },
    },
})

hl.gesture({ fingers = 3, direction = "horizontal", action = "workspace" })
