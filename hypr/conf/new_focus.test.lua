-- Tests for conf/new_focus.lua. Run from ~/.config/hypr: lua conf/new_focus.test.lua
local M = dofile("conf/new_focus.lua")

local function test(name, fn)
    local ok, err = pcall(fn)
    print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ": " .. err))
    if not ok then os.exit(1) end
end
local new = { address = "0xb" }

test("only a mapped layer that may have the keyboard holds it", function()
    assert(not M.held({}))
    assert(not M.held({ { mapped = true, keyboard_interactivity = 0 }, { mapped = false, keyboard_interactivity = 1 } }))
    assert(M.held({ { mapped = true, keyboard_interactivity = 1 } }))
    assert(M.held({ { mapped = true, keyboard_interactivity = 2 } }))
end)
test("waits for the surface, then takes the keyboard", function()
    assert(M.verdict(new, true, "0xa", "0xa", true) == "wait")
    assert(M.verdict(new, true, "0xa", "0xa", false) == "focus")
    assert(M.verdict(new, true, nil, nil, false) == "focus")
end)
test("a window picked meanwhile keeps it", function()
    assert(M.verdict(new, true, "0xa", "0xc", false) == "drop")
    assert(M.verdict(new, true, "0xa", "0xb", true) == "drop")
end)
test("closed, or on another workspace: nothing to do", function()
    assert(M.verdict(nil, false, "0xa", "0xa", false) == "drop")
    assert(M.verdict(new, false, "0xa", "0xa", false) == "drop")
end)
