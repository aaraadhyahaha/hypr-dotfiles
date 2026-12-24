-- Tests for conf/apps.lua. Run from ~/.config/hypr: lua conf/apps.test.lua

local function test(name, fn)
    local ok, err = pcall(fn)
    print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ("\n     " .. tostring(err))))
    if not ok then os.exit(1) end
end

-- load the module against a fake Hyprland and data file
local function load(data, read)
    local rules = {}
    _G.hl = { window_rule = function(r) rules[#rules + 1] = r end }
    local real = io.open
    io.open = function()
        if not data then return nil end
        return { read = read or function() return data end, close = function() end }
    end
    local apps = dofile("conf/apps.lua")
    io.open = real
    _G.hl = nil
    return apps, rules
end

test("the listed classes float, centred, as literals", function()
    local _, rules = load("org.x.Tool\nnwg-look\n")
    assert(#rules == 1 and rules[1].float and rules[1].center, "no rule")
    assert(rules[1].match.class == "^(org\\.x\\.Tool|nwg\\-look)$", rules[1].match.class)
end)

test("a missing or empty file adds no rule", function()
    local _, missing = load(nil)
    local _, empty = load("")
    assert(#missing == 0 and #empty == 0, "added a rule")
end)

test("malformed lines are skipped and never raise", function()
    local apps, rules = load(".*\na|b\n(\n^$\n\0\1\255\n")
    assert(#rules == 0, "added a rule")
    assert(#apps.parse("bad)\ngood\n") == 1, "lost the good line")
    local _, unreadable = load("x", function() return nil, "is a directory" end)
    local _, failing = load("x", function() error("boom") end)
    assert(#unreadable == 0 and #failing == 0, "added a rule")
end)
