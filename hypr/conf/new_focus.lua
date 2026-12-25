-- A new window gets the keyboard, also one that opens while a shell surface has it (the launcher, a menu, a
-- sheet, a note on the desktop). Hyprland gives such a window no focus, and when the surface goes the old
-- window has it again. Here the new one gets it as soon as the surface lets go. See new_focus.test.lua.

local M = {}

local TICK = 30 -- ms; a layer that gives the keyboard back without closing has no event

-- does a layer hold the keyboard, or may it?
function M.held(layers)
    for _, l in ipairs(layers) do
        if l.mapped and l.keyboard_interactivity ~= 0 then return true end
    end
    return false
end

-- "wait", "focus" or "drop". `was`: the active window's address when `win` opened, `now`: today's.
-- `shown`: it is on screen. Another window active meanwhile was picked later, so it keeps the keyboard.
function M.verdict(win, shown, was, now, held)
    if not win or not shown then return "drop" end
    if now == win.address or now ~= was then return "drop" end
    return held and "wait" or "focus"
end

if not hl then return M end

local function active()
    local w = hl.get_active_window()
    return w and w.address
end

-- on the workspace in use, or the scratchpad over it
local function shown(win)
    local ws, mon = hl.get_active_workspace(), hl.get_active_monitor()
    local over, id = mon and mon.active_special_workspace, win and win.workspace and win.workspace.id
    return id ~= nil and ((ws ~= nil and ws.id == id) or (over ~= nil and over.id == id))
end

-- the pointer stays where it is, as when a window opens with nothing in the way
local function focus(win)
    local was = hl.get_config("cursor.no_warps")
    hl.config({ cursor = { no_warps = true } })
    hl.dispatch(hl.dsp.focus({ window = "address:" .. win.address }))
    hl.config({ cursor = { no_warps = was } })
end

local turn = 0 -- the newest window wins
local function watch(address, was, mine)
    hl.timer(function()
        if mine ~= turn then return end
        local win = hl.get_window("address:" .. address)
        local verdict = M.verdict(win, shown(win), was, active(), M.held(hl.get_layers()))
        if verdict == "wait" then watch(address, was, mine)
        elseif verdict == "focus" then focus(win) end
    end, { timeout = TICK, type = "oneshot" })
end

hl.on("window.open", function(win)
    -- nameless windows are XWayland's drag helpers (rules.lua)
    if not win or win.class == "" or active() == win.address or not M.held(hl.get_layers()) then return end
    turn = turn + 1
    watch(win.address, active(), turn)
end)

return M
