-- Tests for conf/float_blur.lua. Run from ~/.config/hypr: lua conf/float_blur.test.lua

local function test(name, fn)
    local ok, err = pcall(fn)
    print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ("\n     " .. tostring(err))))
    if not ok then os.exit(1) end
end

local M = dofile("conf/float_blur.lua")

local function win(address, ws, o)
    local w = { address = address, mapped = true, floating = true, pinned = false, workspace = { id = ws }, tags = {} }
    for k, v in pairs(o or {}) do w[k] = v end
    return w
end

test("a float alone on its workspace uses the cache", function()
    local a = M.alone({ win("a", 1), win("b", 2), win("c", 2) })
    assert(a.a and not a.b and not a.c)
end)

test("a tiled neighbour counts, a tiled window alone doesn't need it, an unmapped one is nobody", function()
    local a = M.alone({ win("a", 1), win("b", 1, { floating = false }), win("c", 2, { floating = false }), win("d", 3), win("e", 3, { mapped = false }) })
    assert(not a.a and not a.b and not a.c and a.d and not a.e)
end)

test("never on a special workspace, nor while a window is pinned", function()
    assert(next(M.alone({ win("a", -98) })) == nil)
    assert(next(M.alone({ win("a", 1), win("p", 2, { pinned = true }) })) == nil)
end)

test("tags are read from a list or a string", function()
    assert(M.tagged({ "float-memory", "alone" }) and M.tagged("float-memory, alone") and M.tagged("alone"))
    assert(not M.tagged({}) and not M.tagged("") and not M.tagged(nil) and not M.tagged("not-alone") and not M.tagged({ "alone2" }))
end)

-- the wiring, against a fake Hyprland that applies tags and keeps timers until run
test("company takes the cache away at once, and it returns only after the wait", function()
    local windows, on, timers = { win("a", 1) }, {}, {}
    _G.hl = {
        window_rule = function(r) assert(r.xray == true and r.match.tag == "alone") end,
        on = function(e, fn) on[e] = fn end,
        timer = function(fn) timers[#timers + 1] = fn end,
        get_windows = function() return windows end,
        dsp = { window = { tag = function(a) return a end } },
        dispatch = function(a)
            for _, w in ipairs(windows) do
                if "address:" .. w.address == a.window then w.tags = a.tag:sub(1, 1) == "+" and { a.tag:sub(2) } or {} end
            end
        end,
    }
    local function settle() local t = timers; timers = {}; for _, fn in ipairs(t) do fn() end end
    dofile("conf/float_blur.lua")
    local a = windows[1]
    assert(not M.tagged(a.tags), "tagged before the wait")
    settle()
    assert(M.tagged(a.tags), "not tagged when alone")
    windows[2] = win("b", 1)
    on["window.open"](windows[2])
    assert(not M.tagged(a.tags), "still cached with company")
    settle()
    assert(not M.tagged(a.tags), "cached again with company")
    windows[2] = nil
    on["window.close"]()
    windows[2] = win("c", 1)
    on["window.open"](windows[2])
    settle()
    assert(not M.tagged(a.tags), "an old timer brought it back")
    _G.hl = nil
end)
