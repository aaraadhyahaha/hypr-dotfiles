-- Finds the last PDF in GTK's recent files list (recently-used.xbel). Pure, so it can be unit tested.

local M = {}

local ENTITIES = { amp = "&", lt = "<", gt = ">", quot = '"', apos = "'" }

local function to_path(href)
    local uri = href:gsub("&(%a+);", ENTITIES)
    local path = uri:match("^file://(/.*)$")
    return path and (path:gsub("%%(%x%x)", function(h) return string.char(tonumber(h, 16)) end))
end

-- The most recently used PDF that `exists(path)` accepts, or nil.
function M.last_pdf(xbel, exists)
    local best, best_time
    for attrs in xbel:gmatch("<bookmark%s+(.-)>") do
        local path = to_path(attrs:match('href="([^"]*)"') or "")
        -- ISO 8601 in UTC, so text order is time order
        local time = attrs:match('modified="([^"]*)"') or ""
        if path and path:lower():match("%.pdf$") and (not best or time > best_time) and exists(path) then
            best, best_time = path, time
        end
    end
    return best
end

return M
