-- Tests for conf/dock.lua. Run from ~/.config/hypr: lua conf/dock.test.lua

local function test(name, fn)
    local ok, err = pcall(fn)
    print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ("\n     " .. tostring(err))))
    if not ok then os.exit(1) end
end

-- load the module against a fake Hyprland and state file
local function load(tsv, windows)
    local moves, open = {}, nil
    local rules = {}
    _G.hl = {
        on = function(_, fn) open = fn end,
        window_rule = function(r) rules[#rules + 1] = r end,
        workspace_rule = function() end,
        layout = { register = function() end },
        dispatch = function(m) moves[#moves + 1] = m end,
        get_windows = function() return windows or {} end,
        dsp = { window = { move = function(a) return a end } },
    }
    local real = io.open
    io.open = function()
        if not tsv then return nil end
        return { read = function() return tsv end, close = function() end }
    end
    local dock = dofile("conf/dock.lua")
    return dock, function(win) open(win) end, moves, function() io.open = real; _G.hl = nil end, rules
end

test("a window the minimize effect tags is invisible", function()
    local _, _, _, done, rules = load("")
    done()
    assert(#rules == 1 and rules[1].match.tag == "dock-unseen", "no rule")
    assert(rules[1].opacity == "0.0 override 0.0 override", "not invisible")
end)

test("a parked window keeps its size", function()
    local dock, _, _, done = load("")
    done()
    local placed = {}
    local function target(size)
        return { window = size and { size = size }, place = function(_, box) placed[#placed + 1] = box end }
    end
    dock.keep_size({ area = { x = 0, y = 28, w = 1920, h = 1052 }, targets = { target({ x = 1896, y = 1028 }), target({ x = 942, y = 1028 }), target(nil) } })
    assert(placed[1].w == 1896 and placed[1].h == 1028, "resized the first")
    assert(placed[2].w == 942 and placed[2].h == 1028, "resized the second")
    assert(placed[3].w == 1920 and placed[3].h == 1052, "no size: not the whole area")
end)

test("parse reads class and workspace, lowercased", function()
    local dock, _, _, done = load("")
    local m = dock.parse("Kitty\t4\nsome app\t1\norg.gnome.Calculator\t9\n")
    done()
    assert(m.kitty == 4 and m["some app"] == 1 and m["org.gnome.calculator"] == 9, "lost a line")
end)

test("malformed lines and the Desk's workspace are skipped", function()
    local dock, _, _, done = load("")
    local m = dock.parse("broken\nkitty 4\na\tx\nb\t0\nc\t10\nd\t2\textra\n\t3\ngood\t2\n")
    done()
    assert(m.good == 2, "lost the good line")
    local n = 0
    for _ in pairs(m) do n = n + 1 end
    assert(n == 1, "kept " .. n .. " lines")
end)

test("an assigned window moves without following, whatever its class's case", function()
    local _, open, moves, done = load("kitty\t4\n")
    open({ class = "Kitty", address = "0x1", workspace = { id = 1, name = "1" } })
    done()
    assert(#moves == 1 and moves[1].workspace == 4 and moves[1].follow == false and moves[1].window == "address:0x1", "no move")
end)

test("nothing moves on the Desk, when unassigned, already there or without a file", function()
    local _, open, moves, done = load("kitty\t4\n")
    open({ class = "kitty", address = "0x1", workspace = { id = 10, name = "desk" } })
    open({ class = "zen", address = "0x2", workspace = { id = 1, name = "1" } })
    open({ class = "kitty", address = "0x3", workspace = { id = 4, name = "4" } })
    open(nil)
    open({})
    done()
    local _, open2, moves2, done2 = load(nil)
    open2({ class = "kitty", address = "0x4", workspace = { id = 1, name = "1" } })
    done2()
    assert(#moves == 0 and #moves2 == 0, "moved " .. #moves + #moves2)
end)

test("a second window stays beside the app where it opens, but not for one elsewhere", function()
    local here = { class = "Kitty", address = "0x9", mapped = true, workspace = { id = 1, name = "1" } }
    local new = { class = "kitty", address = "0x1", mapped = true, workspace = { id = 1, name = "1" } }
    local _, open, moves, done = load("kitty\t4\n", { here, new })
    open(new)
    here.workspace = { id = 2, name = "2" }
    local before = #moves
    open(new)
    done()
    assert(before == 0 and #moves == 1, "moved " .. before .. ", then " .. #moves)
end)
