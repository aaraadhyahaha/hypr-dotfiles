-- Curves & animations: https://wiki.hypr.land/Configuring/Advanced-and-Cool/Animations/

-- GNOME's enable-animations is the one switch (Control Center > Turn Off Animations): read here so a
-- reload or reboot keeps it; ags/service/animations.ts applies changes live
local function animations_on()
    local p = io.popen("gsettings get org.gnome.desktop.interface enable-animations 2>/dev/null")
    if not p then return true end
    local v = p:read("*l")
    p:close()
    return v ~= "false"
end

hl.config({ animations = { enabled = animations_on() } })

-- Timings and curves come from one source shared with AGS: ags/widget/common/motionTokens.ts,
-- generated into conf/motion.lua by `npm run motion` in ~/.config/ags (see ags/DESIGN.md › Motion).
-- Edit that file, not the numbers here, so compositor and shell motion read as one.
local m = require("conf.motion")
for name, points in pairs(m.curves) do
  hl.curve(name, { type = "bezier", points = points })
end

-- Hyprland's speed is in 100ms units
local function speed(ms) return ms / 100 end
local enter, exit = speed(m.ms.enter), speed(m.ms.exit)

hl.animation({ leaf = "global",        enabled = true, speed = enter, bezier = "ease" })
hl.animation({ leaf = "windowsIn",     enabled = true, speed = speed(m.ms.window), bezier = "easeOut", style = "slide bottom" })
hl.animation({ leaf = "windowsOut",    enabled = true, speed = exit,  bezier = "easeIn",  style = "slide bottom" })
hl.animation({ leaf = "windowsMove",   enabled = true, speed = speed(m.ms.window), bezier = "easeOut" })
hl.animation({ leaf = "workspaces",    enabled = true, speed = speed(m.ms.workspace), bezier = "easeOut", style = "slide" })
hl.animation({ leaf = "fade",          enabled = true, speed = speed(m.ms.base), bezier = "ease" })
-- a closing window stays visible for its whole drop
hl.animation({ leaf = "fadeOut",       enabled = true, speed = exit,  bezier = "easeIn" })
-- AGS glass: shell layers and popups. Arrivals match AGS's move (enter, easeOut), so a panel's fade
-- and its motion are one gesture; AGS hides at once, so leaving is the compositor's alone (exit, easeIn).
-- Layers that slide from an edge say so in shell.lua's layer rules; the rest only fade.
hl.animation({ leaf = "layers",        enabled = true, speed = enter, bezier = "easeOut" })
hl.animation({ leaf = "layersIn",      enabled = true, speed = enter, bezier = "easeOut", style = "fade" })
hl.animation({ leaf = "layersOut",     enabled = true, speed = exit,  bezier = "easeIn",  style = "fade" })
hl.animation({ leaf = "fadeLayersIn",  enabled = true, speed = enter, bezier = "easeOut" })
hl.animation({ leaf = "fadeLayersOut", enabled = true, speed = exit,  bezier = "easeIn" })
hl.animation({ leaf = "fadePopupsIn",  enabled = true, speed = enter, bezier = "easeOut" })
hl.animation({ leaf = "fadePopupsOut", enabled = true, speed = exit,  bezier = "easeIn" })
