-- Newly installed settings utilities open floating and centred. AGS writes the list
-- (ags/service/adopt.ts), one window class per line; it is read when the config loads.
-- See apps.test.lua.

local state = os.getenv("XDG_STATE_HOME") or (os.getenv("HOME") .. "/.local/state")
local file = state .. "/ags/apps.lua-data"

-- lines that don't look like a window class are skipped
local function parse(text)
    local classes = {}
    for line in text:gmatch("[^\r\n]+") do
        if line:match("^[%w_][%w%._+ %-]*$") then classes[#classes + 1] = line end
    end
    return classes
end

-- the class as a literal in Hyprland's regex
local function escape(class)
    return (class:gsub("[%.%+%-]", "\\%0"))
end

local function read()
    local f = io.open(file, "r")
    if not f then return "" end
    local text = f:read("a")
    f:close()
    return text or ""
end

if hl then
    local ok, err = pcall(function()
        local classes = parse(read())
        if #classes == 0 then return end
        for i, class in ipairs(classes) do classes[i] = escape(class) end
        hl.window_rule({
            name   = "float-adopted",
            match  = { class = "^(" .. table.concat(classes, "|") .. ")$" },
            float  = true,
            center = true,
        })
    end)
    if not ok then print("apps rules: " .. tostring(err)) end
end

return { parse = parse, escape = escape }
