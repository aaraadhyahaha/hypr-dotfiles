-- What the AGS Settings app saved (ags/service/prefs.ts: one flat JSON object), so a reload or
-- reboot keeps it. The app applies changes live itself.
local dir = os.getenv("XDG_STATE_HOME") or (os.getenv("HOME") .. "/.local/state")
local f = io.open(dir .. "/ags/settings.json", "r")
local text = f and f:read("a") or ""
if f then f:close() end

return {
    number = function(key, default)
        return tonumber(text:match('"' .. key .. '"%s*:%s*(-?[%d.]+)')) or default
    end,
    bool = function(key, default)
        local v = text:match('"' .. key .. '"%s*:%s*(%a+)')
        if v == "true" then return true elseif v == "false" then return false end
        return default
    end,
}
