-- Window, workspace and media binds: https://wiki.hypr.land/Configuring/Basics/Binds/
-- AGS shell binds live in shell.lua.

local mod      = "SUPER"
local terminal = "kitty"

-- Apps & session
hl.bind(mod .. " + Q", hl.dsp.exec_cmd(terminal))
hl.bind(mod .. " + E", hl.dsp.exec_cmd("kitty --class yazi-files yazi")) -- Files
-- not through hypridle (loginctl lock-session): "Keep awake" stops it, and the key has to work then too
hl.bind(mod .. " + L", hl.dsp.exec_cmd("test -x ~/.local/bin/tacet-lock && exec ~/.local/bin/tacet-lock; pidof hyprlock || exec hyprlock"))
hl.bind(mod .. " + T", hl.dsp.exec_cmd("slate toggle")) -- slate todo overlay (daemon: systemd slate.service)
hl.bind(mod .. " + M", hl.dsp.exec_cmd("ags request toggle-power")) -- log out: the power page asks first
-- River dictation (daemon: systemd river.service). ignore_mods: or Super + Right Alt opens the app's menu
hl.bind("Alt_R", hl.dsp.global("river:talk"), { ignore_mods = true }) -- hold to talk, tap for hands-free

-- Window state
hl.bind(mod .. " + C", hl.dsp.window.close())
hl.bind(mod .. " + P", hl.dsp.window.pseudo())
hl.bind(mod .. " + J", hl.dsp.layout("togglesplit")) -- dwindle only

-- Toggle float (Super+V), and reopen an app floating if it was floating when it closed. A window that becomes floating gets the size and spot remembered for its class, or
-- else is placed in free space beside the other floats on its workspace (75%, shrinking to 60% / 45%
-- / 33% of the usable area; least overlap if nothing fits). Existing floats never move.
-- Placement logic: conf/float_place.lua. Memory format: conf/float_memory.lua.
-- Monitor size is in pixels and window size/position is logical, hence the divide by scale.
local float_place  = require("conf.float_place")
local float_memory = require("conf.float_memory")

local memory_path = os.getenv("HOME") .. "/.local/state/hypr-float-memory.tsv"
local memory      = float_memory.load(memory_path)
-- Only Super+V floats are remembered: dialogs float on their own and share their app's class.
-- A tag, since it outlives a config reload, which wipes this file's locals.
local memory_tag  = "float-memory"
local placed      = {} -- address -> rect it last had, so only real changes reach the memory
local float_ratios = { 0.75, 0.6, 0.45, 0.33 }

local function usable_area(mon)
    local res, gaps = mon.reserved, hl.get_config("general.gaps_out")
    return {
        x = mon.x + res.left + gaps.left,
        y = mon.y + res.top + gaps.top,
        w = mon.width / mon.scale - res.left - res.right - gaps.left - gaps.right,
        h = mon.height / mon.scale - res.top - res.bottom - gaps.top - gaps.bottom,
    }
end

local function rect_of(win)
    return { x = win.at.x, y = win.at.y, w = win.size.x, h = win.size.y }
end

local function same_rect(a, b)
    return math.abs(a.x - b.x) <= 1 and math.abs(a.y - b.y) <= 1
        and math.abs(a.w - b.w) <= 1 and math.abs(a.h - b.h) <= 1
end

local function has_memory_tag(win)
    for _, tag in ipairs(win.tags) do
        if tag == memory_tag then return true end
    end
    return false
end

local function remember(win)
    if not (win and win.floating and win.fullscreen == 0 and win.class ~= "" and has_memory_tag(win)) then return end
    local mon, rect = win.monitor, rect_of(win)
    if not mon or (placed[win.address] and same_rect(placed[win.address], rect)) then return end
    placed[win.address] = rect
    local entry = float_memory.to_entry(usable_area(mon), rect)
    entry.floating = memory[win.class] and memory[win.class].floating
    memory[win.class] = entry
    float_memory.save(memory_path, memory)
end

-- Records on close whether the window was floating. Untagged floats (dialogs) don't count.
local function remember_state(win)
    if win.class == "" or (win.floating and not has_memory_tag(win)) then return end
    local entry = memory[win.class]
    if not entry then
        -- Closed where Super+V left it, so remember() had nothing new to save.
        local mon = win.monitor
        if not (win.floating and mon) then return end
        entry = float_memory.to_entry(usable_area(mon), placed[win.address] or rect_of(win))
        memory[win.class] = entry
    elseif entry.floating == win.floating then
        return
    end
    entry.floating = win.floating
    float_memory.save(memory_path, memory)
end

-- Sizes and positions a window that has just become floating.
local function settle(win)
    local mon = win.monitor or hl.get_active_monitor()
    if not mon then return end

    local area, gap = usable_area(mon), hl.get_config("general.gaps_out").top
    local ws, others = win.workspace and win.workspace.id, {}
    for _, o in ipairs(hl.get_windows({ floating = true })) do
        if o.address ~= win.address and o.workspace and o.workspace.id == ws
            and o.mapped and not o.hidden and o.fullscreen == 0 then
            others[#others + 1] = rect_of(o)
        end
    end

    local entry = memory[win.class]
    local r = entry and float_place.restore(area, others, float_memory.to_rect(area, entry), gap)
        or float_place.place(area, others, float_ratios, gap)
    local target = "address:" .. win.address
    hl.dispatch(hl.dsp.window.resize({ x = r.w, y = r.h, window = target }))
    hl.dispatch(hl.dsp.window.move({ x = r.x, y = r.y, window = target }))
    hl.dispatch(hl.dsp.window.tag({ tag = "+" .. memory_tag, window = target }))
    placed[win.address] = r
end

-- Global: the menu bar's Toggle Floating calls it with a window's address (ags/widget/bar/menus/windowMenu.ts)
function toggle_float(address)
    local win = address and hl.get_window("address:" .. address) or not address and hl.get_active_window()
    if not win then return end
    local target = "address:" .. win.address
    remember(win) -- about to tile: its floating rect is gone after the toggle
    hl.dispatch(hl.dsp.window.float({ action = "toggle", window = target }))
    win = hl.get_window(target)
    if win and win.floating then settle(win) end
end
hl.bind(mod .. " + V", function() toggle_float() end)

-- Windows that open floating on their own (dialogs, window rules) are left alone.
hl.on("window.open", function(win)
    if win.workspace and win.workspace.name == "desk" then return end -- the Desk always tiles (desk.lua)
    local entry = memory[win.class]
    if not (entry and entry.floating) or win.floating or win.fullscreen ~= 0 then return end
    hl.dispatch(hl.dsp.window.float({ action = "set", window = "address:" .. win.address }))
    local floated = hl.get_window("address:" .. win.address)
    if floated and floated.floating then settle(floated) end
end)

require("conf.float_top") -- floats stay below the menu bar

-- Moves and resizes have no event, so a float is saved when it loses focus or closes.
local focused
hl.on("window.active", function(win)
    if focused then remember(hl.get_window("address:" .. focused)) end
    focused = win and win.address
end)
hl.on("window.close", function(win)
    remember(win)
    remember_state(win)
    placed[win.address] = nil
end)

-- Focus
for _, dir in ipairs({ "left", "right", "up", "down" }) do
    hl.bind(mod .. " + " .. dir, hl.dsp.focus({ direction = dir }))
end

-- Resize the active window from the keyboard (floating or tiled)
local step = 40
hl.bind(mod .. " + CTRL + right", hl.dsp.window.resize({ x = step,  y = 0,     relative = true }), { repeating = true })
hl.bind(mod .. " + CTRL + left",  hl.dsp.window.resize({ x = -step, y = 0,     relative = true }), { repeating = true })
hl.bind(mod .. " + CTRL + down",  hl.dsp.window.resize({ x = 0,     y = step,  relative = true }), { repeating = true })
hl.bind(mod .. " + CTRL + up",    hl.dsp.window.resize({ x = 0,     y = -step, relative = true }), { repeating = true })

-- Move/resize with mouse drag
hl.bind(mod .. " + mouse:272", hl.dsp.window.drag(),   { mouse = true })
hl.bind(mod .. " + mouse:273", hl.dsp.window.resize(), { mouse = true })

-- Workspaces: mod+[0-9] switch, mod+SHIFT+[0-9] move window (key 0 = workspace 10)
for i = 1, 10 do
    local key = i % 10
    hl.bind(mod .. " + " .. key, hl.dsp.focus({ workspace = i }))
    hl.bind(mod .. " + SHIFT + " .. key, hl.dsp.window.move({ workspace = i }))
end
hl.bind(mod .. " + mouse_down", hl.dsp.focus({ workspace = "e+1" }))
hl.bind(mod .. " + mouse_up",   hl.dsp.focus({ workspace = "e-1" }))

-- Scratchpad (bar.workspaces shows it as special:magic)
hl.bind(mod .. " + S",         hl.dsp.workspace.toggle_special("magic"))
hl.bind(mod .. " + SHIFT + S", hl.dsp.window.move({ workspace = "special:magic" }))

-- Media keys (volume OSD comes from AGS watching wireplumber)
local media = { locked = true, repeating = true }
hl.bind("XF86AudioRaiseVolume", hl.dsp.exec_cmd("wpctl set-volume -l 1 @DEFAULT_AUDIO_SINK@ 5%+"), media)
hl.bind("XF86AudioLowerVolume", hl.dsp.exec_cmd("wpctl set-volume @DEFAULT_AUDIO_SINK@ 5%-"),      media)
hl.bind("XF86AudioMute",        hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SINK@ toggle"),     media)
hl.bind("XF86AudioMicMute",     hl.dsp.exec_cmd("wpctl set-mute @DEFAULT_AUDIO_SOURCE@ toggle"),   media)

hl.bind("XF86AudioNext",  hl.dsp.exec_cmd("playerctl next"),       { locked = true })
hl.bind("XF86AudioPause", hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
hl.bind("XF86AudioPlay",  hl.dsp.exec_cmd("playerctl play-pause"), { locked = true })
hl.bind("XF86AudioPrev",  hl.dsp.exec_cmd("playerctl previous"),   { locked = true })
