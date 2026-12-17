-- The Desk (mod+D): one PDF on the left, one browser window on the right, and nothing else.
-- AGS hides the bar and dock and holds notifications there (ags/service/desk.ts).

local desk_recent = require("conf.desk_recent")

local mod    = "SUPER"
local NAME   = "desk"
local DESK   = "10" -- a number that is only labelled "desk": AstalHyprland misreads named workspaces
-- Papers uses either class, depending on how it was started
local READER = { ["org.gnome.Papers"] = true, papers = true }
local WEB    = { zen = true }
local PAGE   = "https://claude.ai/new" -- Motion is a pinned tab: Zen opens a second URL in its own window

-- PDF left (60%), everything else in the right column. It fills the whole monitor, also the strip
-- the bar reserves: the bar sits below the windows here, so they cover it.
hl.layout.register("desk", {
    recalculate = function(ctx)
        local first = ctx.targets[1]
        local mon = first and first.window and first.window.monitor
        local area = mon and { x = mon.x, y = mon.y, w = mon.width / mon.scale, h = mon.height / mon.scale } or ctx.area
        local left, right = {}, {}
        for _, t in ipairs(ctx.targets) do
            local side = t.window and READER[t.window.class] and left or right
            side[#side + 1] = t
        end
        local split = math.floor(area.w * ((#left == 0 and 0) or (#right == 0 and 1) or 0.6))
        -- an old PDF keeps the same place until it closes (keep_only)
        for _, t in ipairs(left) do t:place({ x = area.x, y = area.y, w = split, h = area.h }) end
        local h = area.h / math.max(1, #right)
        for i, t in ipairs(right) do
            t:place({ x = area.x + split, y = area.y + (i - 1) * h, w = area.w - split, h = h })
        end
    end,
})
hl.workspace_rule({
    workspace    = DESK,
    default_name = NAME,
    layout       = "lua:desk",
    gaps_in      = 0,
    gaps_out     = 0,
    no_rounding  = true,
    no_shadow    = true,
})
-- solid windows: no wallpaper showing through a page you're reading
hl.window_rule({
    name    = "desk-quiet",
    match   = { workspace = DESK },
    no_anim = true,
    opacity = "1.0 override 1.0 override",
})

local function on_desk()
    local ws = hl.get_active_workspace()
    return ws ~= nil and ws.name == NAME
end

local function is_on_desk(win)
    return win.workspace ~= nil and win.workspace.name == NAME
end

-- the Desk's tiled windows of one app (dialogs float)
local function tiled(app)
    local out = {}
    for _, w in ipairs(hl.get_windows()) do
        if app[w.class] and is_on_desk(w) and w.mapped and not w.floating then out[#out + 1] = w end
    end
    return out
end

local function address(win) return "address:" .. win.address end

-- One PDF at a time: Papers keeps the page of the one that closes. The old one waits a moment,
-- covered by the new: a window closing just as another opens crashes the AGS shell (AstalHyprland).
local function keep_only(newest)
    hl.timer(function()
        if not hl.get_window(address(newest)) then return end
        for _, w in ipairs(tiled(READER)) do
            if w.address ~= newest.address then hl.dispatch(hl.dsp.window.close({ window = address(w) })) end
        end
    end, { timeout = 1000, type = "oneshot" })
end

-- arriving and leaving are instant: no slide between workspaces
local function go(workspace)
    local was = hl.get_config("animations.enabled") -- may be off for good
    hl.config({ animations = { enabled = false } })
    hl.dispatch(hl.dsp.focus({ workspace = workspace }))
    hl.config({ animations = { enabled = was } })
end

local function exists(path)
    local f = io.open(path, "r")
    if f then f:close() end
    return f ~= nil
end

local function quote(s) return "'" .. s:gsub("'", "'\\''") .. "'" end

local function open_reader()
    -- the PDF you last had open comes to the Desk
    local open
    for _, w in ipairs(hl.get_windows()) do
        if READER[w.class] and w.mapped and not w.floating and (not open or w.focus_history_id < open.focus_history_id) then open = w end
    end
    if open then
        return hl.dispatch(hl.dsp.window.move({ workspace = DESK, window = address(open) }))
    end
    local data = os.getenv("XDG_DATA_HOME") or (os.getenv("HOME") .. "/.local/share")
    local f = io.open(data .. "/recently-used.xbel", "r")
    local pdf = f and desk_recent.last_pdf(f:read("*a"), exists)
    if f then f:close() end
    hl.exec_cmd(pdf and ("xdg-open " .. quote(pdf)) or "ags request toggle-launcher ,")
end

local function open_web()
    hl.exec_cmd("zen-browser --new-window " .. quote(PAGE))
end

local back -- the workspace to return to
local function toggle()
    if on_desk() then
        return go(back or "previous")
    end
    local ws = hl.get_active_workspace()
    back = ws and ws.addressable_name
    go(DESK)
    if #tiled(READER) == 0 then open_reader() end
    if #tiled(WEB) == 0 then open_web() end
end
hl.bind(mod .. " + D", toggle)
hl.bind(mod .. " + O", hl.dsp.exec_cmd("ags request toggle-launcher ,")) -- PDF mode

hl.on("window.open", function(win)
    if win and READER[win.class] and is_on_desk(win) and not win.floating then keep_only(win) end
end)

return { toggle = toggle } -- for tests: hyprctl eval 'require("conf.desk").toggle()'
