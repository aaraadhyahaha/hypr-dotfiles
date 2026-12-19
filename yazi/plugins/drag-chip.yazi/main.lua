--- What follows the pointer while files are dragged out of Yazi: a chip with the file's icon and name,
--- like the dock's labels, instead of Yazi's plain "1 selected file(s)".
--- Yazi has no setting for it, so this replaces `Dnd.drag` from its preset (preset/components/dnd.lua);
--- if the chip can't be drawn the preset's own text is used.

local M = {}

local HOME = os.getenv("HOME")
local ICONS = HOME .. "/.local/share/icons/Pane-Graphite-Dark/scalable/" -- Pane-Graphite-Light has the same drawings
local COLORS = HOME .. "/.config/ags/colors.scss" -- from matugen, so the chip follows the wallpaper

-- logical px
local H, ICON, PAD, GAP, END, FONT, MAX_TEXT = 32, 20, 8, 7, 13, 13, 220

-- SF Pro Text's advance widths for ASCII 32-126, in 1/1000 em: the chip is sized before it is drawn
local ADVANCE = { 281,311,478,630,630,925,711,297,382,382,472,630,297,472,297,305,630,464,604,627,644,618,637,587,639,637,297,297,630,630,630,513,918,674,657,716,727,596,572,747,742,268,538,659,568,874,742,771,635,771,653,637,634,737,674,968,679,655,662,382,305,382,630,548,500,552,614,560,614,571,362,609,588,247,247,543,253,870,583,591,610,609,390,515,363,583,542,774,524,543,539,382,259,382,630 }

local TYPES = {
	["application-pdf"] = "pdf",
	["image-x-generic"] = "png jpg jpeg gif webp avif svg bmp tiff heic jxl ico",
	["video-x-generic"] = "mp4 mkv webm mov avi m4v",
	["audio-x-generic"] = "mp3 flac ogg opus wav m4a aac",
	["package-x-generic"] = "zip tar gz xz zst bz2 7z rar deb rpm",
	["font-x-generic"] = "ttf otf woff woff2",
	["text-x-script"] = "sh py js ts tsx jsx lua rs c h cpp go java rb css scss json toml yaml yml xml",
	["text-html"] = "html htm",
	["x-office-document"] = "doc docx odt rtf",
	["x-office-spreadsheet"] = "xls xlsx ods csv",
	["x-office-presentation"] = "ppt pptx odp",
}
local BY_EXT = {}
for icon, exts in pairs(TYPES) do
	for ext in exts:gmatch("%S+") do
		BY_EXT[ext] = icon
	end
end

local function read(path)
	local f = io.open(path, "rb")
	if not f then
		return nil
	end
	local s = f:read("*a")
	f:close()
	return s
end

local function chars(s)
	local t = {}
	for c in s:gmatch("[%z\1-\127\194-\244][\128-\191]*") do
		t[#t + 1] = c
	end
	return t
end

local function width(t, i, j)
	local w = 0
	for k = i, j do
		local b = t[k]:byte()
		-- outside ASCII: accented Latin is near 600, three- and four-byte characters may be full width
		w = w + (b < 128 and (ADVANCE[b - 31] or 0) or b < 224 and 620 or 1000)
	end
	return w * FONT / 1000
end

--- the name cut in the middle, so its extension stays readable
local function fit(name)
	local t = chars((name:gsub("%c", " ")))
	if width(t, 1, #t) <= MAX_TEXT then
		return table.concat(t), width(t, 1, #t)
	end
	local tail = math.max(2, #t - 9)
	local w, head = width(t, tail, #t) + FONT, 0
	while head + 1 < tail and w + width(t, head + 1, head + 1) <= MAX_TEXT do
		head = head + 1
		w = w + width(t, head, head)
	end
	return table.concat(t, "", 1, head) .. "…" .. table.concat(t, "", tail), w
end

local function escape(s) return (s:gsub("&", "&amp;"):gsub("<", "&lt;"):gsub(">", "&gt;")) end

local function icon_svg(path, dir)
	local ext = path:match("%.([^./]+)$")
	local name = dir and "places/folder" or "mimetypes/" .. (ext and BY_EXT[ext:lower()] or "text-x-generic")
	local svg = read(ICONS .. name .. ".svg")
	return svg and svg:match("<svg[^>]*>(.*)</svg>") or ""
end

--- the PNG and its size in device px
local function chip(first, dir, n, scale)
	local scss = read(COLORS) or ""
	local color = function(name, default) return scss:match("%$" .. name:gsub("%-", "%%-") .. ":%s*(#%x+)") or default end
	local label, w = fit(n == 1 and first:match("([^/]*)$") or n .. " items")
	local W = math.ceil(PAD + ICON + GAP + w + END)
	local pw, ph = math.floor(W * scale + 0.5), math.floor(H * scale + 0.5)
	local svg = string.format(
		[[<svg xmlns="http://www.w3.org/2000/svg" width="%d" height="%d" viewBox="0 0 %d %d">
<rect x=".5" y=".5" width="%d" height="%d" rx="%g" fill="%s" fill-opacity=".95" stroke="%s" stroke-opacity=".14"/>
<svg x="%d" y="%d" width="%d" height="%d" viewBox="0 0 128 128">%s</svg>
<text x="%d" y="20.6" font-family="SF Pro Text" font-size="%d" fill="%s" xml:space="preserve">%s</text></svg>]],
		pw, ph, W, H, W - 1, H - 1, (H - 1) / 2, color("surface-container", "#1e1f22"), color("on-surface", "#e4e4e6"),
		PAD, (H - ICON) // 2, ICON, ICON, icon_svg(first, dir),
		PAD + ICON + GAP, FONT, color("on-surface", "#e4e4e6"), escape(label)
	)
	local base = os.tmpname()
	local f = io.open(base, "wb")
	f:write(svg)
	f:close()
	local out = io.popen("rsvg-convert " .. base .. " 2>/dev/null", "r")
	local png = out:read("*a")
	out:close()
	os.remove(base)
	return png:sub(2, 4) == "PNG" and png or nil, pw, ph
end

--- the focused monitor's scale: the picture is in device px
local function monitor_scale()
	local p = io.popen("hyprctl monitors 2>/dev/null", "r")
	local s = p:read("*a")
	p:close()
	local scale
	for at, focused in s:gmatch("scale: ([%d.]+).-focused: (%a+)") do
		scale = focused == "yes" and at or scale
	end
	return tonumber(scale) or 1
end

local function offer()
	local files = {}
	for _, f in pairs(cx.active.selected) do
		files[#files + 1] = f
	end
	local hovered = cx.active.current.hovered
	if #files == 0 and hovered then
		files[1] = hovered
	end
	if #files == 0 then
		return false
	end

	-- several: a file's icon if there is one, as "3 items" beside a folder reads as what is in it
	local face = files[1]
	for _, f in ipairs(files) do
		if not f.cha.is_dir then
			face = f
			break
		end
	end

	local ok, png, w, h = pcall(function()
		return chip(tostring(face.path), face.cha.is_dir, #files, monitor_scale())
	end)
	if not ok or not png then
		ya.err("drag-chip: not drawn: " .. tostring(png))
		return require("dnd").offer_uri_list()
	end

	rt.tty:queue("AgreeDrag", { type = "either", mimes = { "text/uri-list" } })
	rt.tty:queue("PresentDrag", { idx = 0, data = table.concat(require("dnd").selected_uri_list(), "\r\n") })
	rt.tty:queue("PresentDragIcon", { format = 100, opacity = 1024, width = w, height = h, data = png })
	rt.tty:queue("StartDrag", {})
	rt.tty:flush()
	return true
end

function M:setup()
	local drag = Dnd.drag
	function Dnd.drag(event)
		if event.type == "offer" then
			Dnd._dragging = offer()
		else
			drag(event)
		end
	end
end

return M
