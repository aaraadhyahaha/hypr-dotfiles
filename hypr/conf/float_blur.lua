-- A floating window blurs what is behind it again on every frame it draws (3 passes): about ten times the GPU
-- time of a tiled one, which reads Hyprland's cached blur of the wallpaper and the desktop's widgets. Alone on
-- its workspace, a float has only those behind it too, so it reads the same cache (`xray`) and looks the same.
-- With any other window there it blurs live: the cache would show wallpaper where that window is.

local TAG = "alone"
local SETTLE = 600 -- ms: longer than a window takes to fade out or slide away

local M = {}

-- The addresses of the windows that may use the cache. Pure, so it runs under plain lua; see float_blur.test.lua.
-- Special workspaces (id < 1) open over another one, and a pinned window lies on all of them.
function M.alone(windows)
    local count, out = {}, {}
    for _, w in ipairs(windows) do
        if w.mapped and w.pinned then return {} end
        local id = w.mapped and w.workspace and w.workspace.id
        if id then count[id] = (count[id] or 0) + 1 end
    end
    for _, w in ipairs(windows) do
        local id = w.mapped and w.floating and w.workspace and w.workspace.id
        if id and id > 0 and count[id] == 1 then out[w.address] = true end
    end
    return out
end

-- `tags` is a list, or one string with commas
function M.tagged(tags)
    if type(tags) == "string" then return ("," .. tags:gsub("%s", "") .. ","):find("," .. TAG .. ",", 1, true) ~= nil end
    for _, t in ipairs(tags or {}) do if t == TAG then return true end end
    return false
end

if not hl then return M end

hl.window_rule({ name = "float-alone-blur", match = { tag = TAG }, xray = true })

local function tag(win, sign)
    hl.dispatch(hl.dsp.window.tag({ tag = sign .. TAG, window = "address:" .. win.address }))
end

-- company takes the cache away at once; it comes back only when `settled`, so not under a window still leaving
local function refresh(settled)
    local windows = hl.get_windows()
    local alone = M.alone(windows)
    for _, w in ipairs(windows) do
        local has = M.tagged(w.tags)
        if has and not alone[w.address] then tag(w, "-")
        elseif settled and alone[w.address] and not has then tag(w, "+") end
    end
end

local function guarded(settled)
    local ok, err = pcall(refresh, settled)
    if not ok then print("float blur: " .. tostring(err)) end
end

local turn = 0
local function changed()
    guarded(false)
    turn = turn + 1
    local mine = turn
    hl.timer(function() if mine == turn then guarded(true) end end, { timeout = SETTLE, type = "oneshot" })
end

for _, event in ipairs({ "window.open", "window.close", "window.destroy", "window.move_to_workspace", "window.pin" }) do
    hl.on(event, changed)
end
hl.on("window.update_state", function(_, changes) if changes and changes.float then changed() end end)
changed() -- a reload keeps the windows and their tags, but not this file's state

return M
