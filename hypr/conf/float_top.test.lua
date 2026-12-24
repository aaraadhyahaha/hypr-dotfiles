-- Tests for conf/float_top.lua. Run from ~/.config/hypr: lua conf/float_top.test.lua
local corrected = dofile("conf/float_top.lua").corrected

local function test(name, fn)
    local ok, err = pcall(fn)
    print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ": " .. err))
    if not ok then os.exit(1) end
end
local bar, bare = { y = 0, zone = 28 }, { y = 0, zone = 0 }
local function float(y, fullscreen) return { y = y, floating = true, fullscreen = fullscreen or 0 } end

test("a top under the bar goes to the bar's edge", function()
    assert(corrected(float(-40), bar) == 28)
    assert(corrected(float(27), bar) == 28)
end)
test("at or below the edge it stays", function()
    assert(corrected(float(28), bar) == nil)
    assert(corrected(float(500), bar) == nil)
end)
test("the zone counts from its own monitor's top", function()
    assert(corrected(float(1085), { y = 1080, zone = 28 }) == 1108)
    assert(corrected(float(-1060), { y = -1080, zone = 28 }) == -1052)
end)
test("tiled and fullscreen windows, and a screen without a bar, are left alone", function()
    assert(corrected({ y = 0, floating = false, fullscreen = 0 }, bar) == nil)
    assert(corrected(float(0, 2), bar) == nil)
    assert(corrected(float(-40), bare) == nil)
end)
