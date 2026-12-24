-- The dock's "Assign to Workspace" (ags/widget/dock): a new window of an assigned class goes to
-- its workspace without taking you along. AGS writes the file, one "class<TAB>workspace" per line;
-- it is read as each window opens, so a change applies at once. See dock.test.lua.

local state = os.getenv("XDG_STATE_HOME") or (os.getenv("HOME") .. "/.local/state")
local file = state .. "/ags/dock-assign.tsv"

-- class (lowercase) -> workspace 1..9 (10 is the Desk); lines that don't parse are skipped
local function parse(text)
    local assign = {}
    for line in text:gmatch("[^\r\n]+") do
        local class, ws = line:match("^([^\t]+)\t(%d+)$")
        ws = tonumber(ws)
        if class and ws >= 1 and ws <= 9 then assign[class:lower()] = ws end
    end
    return assign
end

-- a dialog or second window of an app in use where it opens stays beside it
local function in_use(win)
    if not win.workspace then return false end
    for _, w in ipairs(hl.get_windows()) do
        if w.address ~= win.address and w.mapped and w.class and w.class:lower() == win.class:lower()
            and w.workspace and w.workspace.id == win.workspace.id then return true end
    end
    return false
end

local function place(win)
    -- what opens on the Desk stays there (desk.lua)
    if not win or not win.class or (win.workspace and win.workspace.name == "desk") then return end
    local f = io.open(file, "r")
    if not f then return end
    local text = f:read("a")
    f:close()
    local ws = parse(text or "")[win.class:lower()]
    if not ws or (win.workspace and win.workspace.id == ws) or in_use(win) then return end
    hl.dispatch(hl.dsp.window.move({ workspace = ws, follow = false, window = "address:" .. win.address }))
end

-- Minimized windows keep the size they had, one over the other: tiled side by side, each would be resized
-- on its way in and again on its way out, and an app takes many frames to redraw itself.
local function keep_size(ctx)
    for _, t in ipairs(ctx.targets) do
        local size = t.window and t.window.size
        local w, h = size and size.x or 0, size and size.y or 0
        if w < 1 or h < 1 then w, h = ctx.area.w, ctx.area.h end
        t:place({ x = ctx.area.x, y = ctx.area.y, w = w, h = h })
    end
end

if hl then
    hl.layout.register("dockmin", { recalculate = keep_size })
    hl.workspace_rule({ workspace = "special:dockmin", layout = "lua:dockmin", gaps_in = 0, gaps_out = 0 })
    -- the minimize effect (ags/widget/dock/Effect.ts) tags a window it is still drawing on its way back:
    -- invisible, so it can be placed first. Required last, so this wins over the other opacity rules
    hl.window_rule({ name = "ags-dock-unseen", match = { tag = "dock-unseen" }, opacity = "0.0 override 0.0 override" })
    hl.on("window.open", function(win)
        local ok, err = pcall(place, win)
        if not ok then print("dock assign: " .. tostring(err)) end
    end)
end

return { parse = parse, keep_size = keep_size }
