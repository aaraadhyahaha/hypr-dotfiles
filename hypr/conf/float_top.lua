-- Floating windows stay below the menu bar, as on macOS: a window's top never rests under the bar's zone.
-- Hyprland has no event for a move, so this looks when the mouse button goes up (its own drag or an app's
-- title bar), when a window opens or starts to float, and after keep_below_bar() from a bind.
-- No bar (focus mode) reserves nothing, so there is nothing to keep clear of.

local M = {}

-- Where the window's top has to go, or nil if it is fine. `win`: y and fullscreen; `mon`: y and the bar's zone.
-- Pure, so it runs under plain lua; see float_top.test.lua.
function M.corrected(win, mon)
    if not win.floating or (win.fullscreen or 0) ~= 0 or mon.zone <= 0 then return nil end
    local top = mon.y + mon.zone
    if win.y >= top then return nil end
    return top
end

if not hl then return M end

local function keep(win)
    local mon = win and win.floating and win.monitor
    if not mon then return end
    local y = M.corrected({ y = win.at.y, floating = win.floating, fullscreen = win.fullscreen }, { y = mon.y, zone = mon.reserved.top })
    if y then hl.dispatch(hl.dsp.window.move({ x = win.at.x, y = y, window = "address:" .. win.address })) end
end

-- Global: for binds that move or resize the active window
function keep_below_bar() keep(hl.get_active_window()) end

-- every release, whatever is held: only the active window is looked at, and the click still reaches the app
hl.bind("mouse:272", keep_below_bar, { release = true, non_consuming = true, ignore_mods = true, transparent = true })
hl.bind("mouse:273", keep_below_bar, { release = true, non_consuming = true, ignore_mods = true, transparent = true })
hl.on("window.open", keep)
hl.on("window.update_state", function(win, changes)
    if changes and changes.float then keep(win) end
end)

return M
