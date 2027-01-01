-- AGS shell: IPC keybinds and layer rules (~/.config/ags, FEATURE_MAP `ext.hypr`).
-- Each `ags request <cmd>` maps to an `if` in ags/app.ts.

local mod = "SUPER"
local function ags(cmd) return hl.dsp.exec_cmd("ags request " .. cmd) end

hl.bind(mod .. " + Space",       ags("toggle-launcher"))
hl.bind(mod .. " + period",      ags("toggle-launcher :")) -- emoji mode
hl.bind(mod .. " + SHIFT + F",   ags("toggle-files"))
hl.bind(mod .. " + SHIFT + V",   ags("toggle-clipboard"))
hl.bind(mod .. " + W",           ags("toggle-wallpapers"))
hl.bind(mod .. " + G",           ags("toggle-widgets")) -- desktop edit mode + gallery
hl.bind(mod .. " + F",           ags("toggle-focus")) -- focus mode: only the windows stay
hl.bind(mod .. " + A",           ags("toggle-cc")) -- Control Center
hl.bind(mod .. " + SHIFT + M",   ags("menubar toggle")) -- the menu bar from the keyboard
hl.bind(mod .. " + N",           ags("toggle-datemenu")) -- notifications and calendar
hl.bind(mod .. " + X",           ags("toggle-power")) -- the Control Center's power page
hl.bind(mod .. " + comma",       ags("toggle-settings"))
hl.bind(mod .. " + H",           ags("dock minimize")) -- the window goes into the dock
hl.bind(mod .. " + SHIFT + H",   ags("dock hide-app"))
hl.bind(mod .. " + SHIFT + D",   ags("dock focus")) -- the arrows drive the dock
hl.bind(mod .. " + ALT + D",     ags("dock hiding")) -- autohide on or off
hl.bind("Print",                 ags("toggle-shotmenu"))
hl.bind("SHIFT + Print",         ags("screenshot-full"))
hl.bind(mod .. " + SHIFT + R",   hl.dsp.exec_cmd("sh -c 'ags quit; sleep 0.3; setsid ~/.config/hypr/scripts/ags-run.sh'"))

-- Brightness keys drive the OSD
hl.bind("XF86MonBrightnessUp",   hl.dsp.exec_cmd("brightnessctl -n1 set 5%+ && ags request osd-brightness"), { locked = true, repeating = true })
hl.bind("XF86MonBrightnessDown", hl.dsp.exec_cmd("brightnessctl -n1 set 5%- && ags request osd-brightness"), { locked = true, repeating = true })

-- Layer rules. Hyprland fades shell layers (fadeLayers*/fadePopups* in animations.lua) so the
-- blur fades with the glass; it also slides the layers below, and AGS moves the rest
-- (ags/widget/common/motion.ts).
-- A new AGS layer window needs its namespace added to ags-blur.

-- "shot" is the region selector: it must vanish instantly before grim captures, and stay unblurred.
-- "fontbench" is scripts/fontbench: grim captures its cards right after first paint, so no fade.
-- "tacet-unlock" replaces the lock screen in one frame and fades itself (ags lock.screen).
-- "closing" is the end of the session (ags closing): it covers everything but a password prompt.
hl.layer_rule({
    name    = "ags-no-anim",
    match   = { namespace = "^(shot|fontbench|dock-fx|launcher|launcher-away|tacet-unlock|closing|river)$" },
    no_anim = true,
})

hl.layer_rule({ name = "ags-closing-top", match = { namespace = "^closing$" }, order = -1 })

-- the screenshot session's toolbar stays above the "shot" overlay on the same layer, so its
-- mode buttons take the pointer (map order alone doesn't hold). Hyprland sorts layers by order
-- descending: a LOWER order is nearer the top.
hl.layer_rule({
    name  = "ags-shotmenu-top",
    match = { namespace = "^shotmenu$" },
    order = -1,
})

-- every surface has a home edge: sheets pull down from the top, the OSD and the screenshot
-- toolbar come up from the bottom, and each leaves the way it came
hl.layer_rule({
    name      = "ags-sheets",
    match     = { namespace = "^(wallpapers|auth|closing-card)$" },
    animation = "slide top",
})
-- the admin password prompt (ags auth.prompt): the menus' card, blurred as they are, over a veil that only fades.
-- The card that names the apps a shutdown waits for (ags closing) looks and moves the same
hl.layer_rule({ name = "ags-auth", match = { namespace = "^(auth|closing-card)$" }, blur = true, ignore_alpha = 0.5, order = -2 })

hl.layer_rule({
    name      = "ags-risers",
    match     = { namespace = "^(osd|shotmenu)$" },
    animation = "slide bottom",
})

hl.layer_rule({
    name         = "ags-blur",
    match        = { namespace = "^(desktop|launcher)$" },
    blur         = true,
    ignore_alpha = 0.1,
})

-- the screenshot toolbar and preview, the OSD and the toasts are menu cards with the menus' shadow, which must stay unblurred.
-- So must the wallpaper picker's
hl.layer_rule({ name = "ags-shotmenu-blur", match = { namespace = "^(shotmenu|shotpreview|osd|toasts|wallpapers)$" }, blur = true, ignore_alpha = 0.5 })

-- the desktop's popups are blurred too. It only ever sits over the wallpaper
-- (bottom layer), so xray costs nothing visually: its blur comes from Hyprland's cached wallpaper
-- blur instead of being recomputed each time a widget redraws.
hl.layer_rule({
    name        = "desktop-blur-popups",
    match       = { namespace = "^desktop$" },
    blur_popups = true,
    ignore_alpha = 0.1,
})
-- the menu bar (ags bar.menubar): nothing on it or opened from it fades. The host is one full-screen layer
-- that holds every menu and catches the clicks outside, so it lies over the dock (order 0, mapped later) but
-- under the bar, which keeps the pointer (a lower order is nearer the top). Only the menus themselves (0.66)
-- are blurred, not their shadow (0.28)
hl.layer_rule({ name = "ags-menubar-still", match = { namespace = "^menubar(-host|-shade|-scrim)?$" }, no_anim = true })
hl.layer_rule({ name = "ags-menubar-top", match = { namespace = "^menubar$" }, order = -1 })
hl.layer_rule({ name = "ags-menubar-host", match = { namespace = "^menubar-host$" }, blur = true, ignore_alpha = 0.5 })
-- the strip behind the bar in desktop edit mode: the desktop's own blur (ags-blur, ags-desktop-xray), so no seam
hl.layer_rule({ name = "ags-menubar-scrim", match = { namespace = "^menubar-scrim$" }, blur = true, xray = true, ignore_alpha = 0.1 })
hl.layer_rule({ name = "ags-desktop-xray", match = { namespace = "^desktop$" }, xray = true })

-- the dock (ags/widget/dock) comes from its own edge
for _, edge in ipairs({ "bottom", "left", "right" }) do
    hl.layer_rule({
        name      = "ags-dock-" .. edge,
        match     = { namespace = "^dock-" .. edge .. "(-solid)?$" },
        animation = "slide " .. edge,
    })
end
hl.layer_rule({
    name         = "ags-dock-blur",
    match        = { namespace = "^dock-(bottom|left|right)(-solid)?$" },
    blur         = true,
    ignore_alpha = 0.2,
    blur_popups  = true,
})
-- always-visible dock: nothing tiles under it, so cached wallpaper blur is free and looks the same
hl.layer_rule({ name = "ags-dock-xray", match = { namespace = "^dock-(bottom|left|right)-solid$" }, xray = true })

-- the minimize effect's overlay draws a window over its own place: the cached wallpaper blur is what
-- the window itself shows there, so nothing changes when it takes over. No fade (ags-no-anim above).
-- Below ignore_alpha are only anti-aliased edge px, which must mix with what is really under them; a
-- translucent window (kitty, unfocused: 0.8 * 0.92) is above it
hl.layer_rule({ name = "ags-dock-fx", match = { namespace = "^dock-fx$" }, blur = true, xray = true, ignore_alpha = 0.6 })

-- the dock's click catcher (mapped only in keyboard mode) lies under the shell's other top layers,
-- the dock included: a higher order is nearer the bottom
hl.layer_rule({ name = "ags-dock-catch", match = { namespace = "^dock-catch$" }, order = 1, no_anim = true })

-- the Settings app (ags/widget/settings) draws its own see-through background, like kitty:
-- the global opacity would fade its text too. It appears at once, like the launcher
hl.window_rule({
    name    = "ags-settings",
    match   = { class = "^ags-settings$" },
    opacity = "1.0 override 0.92 override",
    no_anim = true,
})
