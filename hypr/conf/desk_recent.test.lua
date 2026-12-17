-- Tests for conf/desk_recent.lua. Run from ~/.config/hypr: lua conf/desk_recent.test.lua

local last_pdf = dofile("conf/desk_recent.lua").last_pdf

local XBEL = [[
<xbel version="1.0">
  <bookmark href="file:///h/Old.pdf" added="2026-12-01T00:00:00Z" modified="2026-12-01T00:00:00Z" visited="2026-12-01T00:00:00Z"><info/></bookmark>
  <bookmark href="file:///h/Physics%20%28XII%29%20Q&amp;A.PDF" added="2026-11-01T00:00:00Z" modified="2026-12-10T08:00:00.5Z" visited="x"><info/></bookmark>
  <bookmark href="file:///h/photo.png" added="2026-12-17T00:00:00Z" modified="2026-12-17T00:00:00Z" visited="x"><info/></bookmark>
  <bookmark href="https://example.com/web.pdf" added="2026-12-17T00:00:00Z" modified="2026-12-17T00:00:00Z" visited="x"><info/></bookmark>
</xbel>]]

local function test(name, fn)
    local ok, err = pcall(fn)
    print((ok and "ok   " or "FAIL ") .. name .. (ok and "" or ("\n     " .. tostring(err))))
    if not ok then os.exit(1) end
end
local function yes() return true end

test("newest local PDF wins, with its name decoded", function()
    assert(last_pdf(XBEL, yes) == "/h/Physics (XII) Q&A.PDF")
end)
test("a deleted PDF is skipped", function()
    assert(last_pdf(XBEL, function(p) return p == "/h/Old.pdf" end) == "/h/Old.pdf")
end)
test("no PDFs -> nil", function()
    assert(last_pdf("<xbel></xbel>", yes) == nil)
end)
