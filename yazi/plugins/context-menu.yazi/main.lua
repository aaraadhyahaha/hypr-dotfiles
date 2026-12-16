--- @since 26.9.1
-- Right-click menu: click, hover, scroll or arrow keys; the letters on the right work too.
-- The menu is a Modal child. While it is open a silent `ya.which` holds the keyboard, and Root's mouse
-- functions (wrapped in `setup`) send the mouse here. Items are plain tables: { label, run, arg, key, sub }.
-- Paths are kept as strings: a Url is used up when it crosses threads (ya.sync, ya.emit).

local M = {}

local HOME = os.getenv("HOME")
local PLACES = {
	{ "Home", HOME },
	{ "Desktop", HOME .. "/Desktop" },
	{ "Documents", HOME .. "/Documents" },
	{ "Downloads", HOME .. "/Downloads" },
	{ "Pictures", HOME .. "/Pictures" },
	{ "Music", HOME .. "/Music" },
	{ "Videos", HOME .. "/Videos" },
	{ "Projects", HOME .. "/Projects" },
}
-- stylua: ignore
local ARCHIVES = { zip = true, ["7z"] = true, rar = true, tar = true, gz = true, tgz = true, bz2 = true, tbz2 = true, xz = true, txz = true, zst = true, tzst = true, iso = true, cbz = true, cbr = true }
local DOUBLE_CLICK = 0.4 -- seconds

local SEP = { sep = true }

-- ── State (main thread) ─────────────────────────────────────────────────────────────────────────────

-- The terminal reports bare pointer movement only in mode 1003: on while a menu is open, for hover.
local function track_hover(on)
	local modes = on and "\27[?1003h" or "\27[?1003l\27[?1000h\27[?1002h"
	rt.tty:queue("Print", { modes })
	rt.tty:flush()
end

local function close(st)
	if not st.menu then
		return
	end
	Modal:children_remove(st.child)
	st.menu, st.child = nil, nil
	track_hover(false)
	ui.render()
end

local function step_cursor(menu, by)
	local n, i = #menu.items, menu.cursor
	repeat
		i = (i - 1 + by) % n + 1
	until not menu.items[i].sep
	menu.cursor = i
	ui.render()
end

local open_menu = ya.sync(function(st, items, x, y)
	close(st)
	local label, key = 0, 0
	for _, it in ipairs(items) do
		if not it.sep then
			label = math.max(label, ui.width(it.label))
			key = math.max(key, ui.width(it.sub and "›" or it.key or ""))
		end
	end
	st.token = (st.token or 0) + 1
	-- borders, a space on each side, two between the columns
	st.menu = { items = items, x = x, y = y, w = label + key + 6, cursor = 1, skip = 0 }
	st.child = Modal:children_add(st, 10)
	track_hover(true)
	ui.render()
	return st.token
end)

-- What a key or click led to: false = closed, nil = still open, a number = the chosen item
local advance = ya.sync(function(st, token, cmd)
	if not st.menu or st.token ~= token then
		return false
	end
	local menu = st.menu
	local picked = menu.picked or type(cmd) == "number" and cmd or cmd == "pick" and menu.cursor
	if picked then
		close(st)
		return picked
	elseif cmd == "quit" then
		close(st)
		return false
	elseif cmd == "up" or cmd == "down" then
		step_cursor(menu, cmd == "up" and -1 or 1)
	end
end)

local context = ya.sync(function(st)
	local folder = cx.active.current
	local at = st.at or { x = 4, y = 3 + folder.cursor - folder.offset }
	st.at = nil

	local c = {
		x = at.x,
		y = at.y,
		cwd = tostring(folder.cwd),
		trash = tostring(folder.cwd):find("^trash:") ~= nil,
		virtual = folder.cwd.spec.is_virtual,
		yanked = #cx.yanked,
		targets = {},
	}
	if not at.empty and folder.hovered then
		for _, f in pairs(cx.active.selected) do
			c.targets[#c.targets + 1] = tostring(f.url)
		end
		local h = folder.hovered
		if #c.targets == 0 then
			c.targets[1] = tostring(h.url)
		end
		c.is_dir = #c.targets == 1 and h.cha.is_dir
	end
	return c
end)

-- ── Drawing and mouse (main thread) ─────────────────────────────────────────────────────────────────

function M:new(area)
	local m = self.menu
	if m then
		local max = area.h - 1 -- the status line stays visible
		local h = math.min(#m.items + 2, max)
		local w = math.min(m.w, area.w)
		local rows = h - 2
		m.skip = ya.clamp(math.max(0, m.cursor - rows), m.skip, math.min(m.cursor - 1, #m.items - rows))
		self._area = ui.Rect {
			x = math.max(0, math.min(m.x, area.w - w)),
			y = math.max(0, math.min(m.y, max - h)),
			w = w,
			h = h,
		}
	end
	return self
end

function M:reflow() return self.menu and { self } or {} end

function M:redraw()
	local m, area = self.menu, self._area
	if not m then
		return {}
	end

	local inner, lines = area.w - 2, {}
	local muted = ui.Style():fg("darkgray")
	for i = m.skip + 1, math.min(#m.items, m.skip + area.h - 2) do
		local it = m.items[i]
		if it.sep then
			lines[#lines + 1] = ui.Line(string.rep("─", inner)):style(muted)
		else
			local hint = it.sub and "›" or it.key or ""
			local gap = math.max(1, inner - 2 - ui.width(it.label) - ui.width(hint))
			local line = ui.Line { " ", it.label, string.rep(" ", gap), ui.Span(hint):style(muted), " " }
			lines[#lines + 1] = line:style(i == m.cursor and th.indicator.current or ui.Style():fg("white"))
		end
	end

	return {
		ui.Clear(area),
		ui.Border(ui.Edge.ALL):area(area):type(ui.Border.ROUNDED):style(muted),
		ui.Text(lines):area(area:pad(ui.Pad(1, 1, 1, 1))),
	}
end

local function inside(st, event)
	return st._area:contains(ui.Rect { x = event.x, y = event.y })
end

local function item_at(st, event)
	local a, m = st._area, st.menu
	if event.x <= a.x or event.x >= a.x + a.w - 1 or event.y <= a.y or event.y >= a.y + a.h - 1 then
		return
	end
	local i = event.y - a.y + m.skip
	return m.items[i] and not m.items[i].sep and i or nil
end

local function hover(st, event)
	local i = item_at(st, event)
	if i and i ~= st.menu.cursor then
		st.menu.cursor = i
		ui.render()
	end
end

-- Returns true when the click belongs to the menu
local function menu_click(st, event, up)
	local m = st.menu
	if up then
		-- a right button held since the menu opened picks where it is let go, unless it never moved
		local dragged = event.is_right and (event.x ~= m.x or event.y ~= m.y)
		local i = (event.is_left or dragged) and item_at(st, event)
		if i then
			m.picked = i
			ya.emit("which:dismiss", {})
		end
		return true
	elseif inside(st, event) then
		hover(st, event)
		return true
	end
	close(st)
	ya.emit("which:dismiss", {})
	return not event.is_right -- a right click elsewhere opens the menu there
end

function M:setup()
	local st = self
	local root = { click = Root.click, scroll = Root.scroll, drag = Root.drag, move = Root.move }

	function Root:click(event, up)
		if st.menu then
			if not menu_click(st, event, up) then
				-- the key prompt still counts as open until the next event, so Root would drop this click
				local c = ya.child_at(ui.Rect { x = event.x, y = event.y }, self:reflow())
				if c and c.click then
					c:click(event, up)
				end
			end
			return
		end
		local layer = tostring(cx.layer)
		if not up and (layer == "spot" or layer == "tasks") then
			return ya.emit(layer .. ":close", {}) -- a click closes Properties and the task list
		end
		return root.click(self, event, up)
	end

	function Root:scroll(event, step)
		if st.menu then
			local to = st.menu.cursor + step
			if to >= 1 and to <= #st.menu.items then -- the wheel stops at the ends, the keys go round
				step_cursor(st.menu, step)
			end
			return
		end
		return root.scroll(self, event, step)
	end

	function Root:move(event)
		if st.menu then
			return hover(st, event)
		end
		return root.move(self, event)
	end

	function Root:drag(event)
		if st.menu then
			return event.type == "legacy" and hover(st, event)
		end
		return root.drag(self, event)
	end

	local entity_click = Entity.click
	function Entity:click(event, up)
		if up or event.is_middle then
			return
		end

		local file, url = self._file, tostring(self._file.url)
		if event.is_right then
			-- right-clicking outside the selection drops it, so the menu acts on what was clicked
			if #cx.active.selected > 0 and not file:is_selected() then
				ya.emit("escape", { select = true })
			end
			st.at = { x = event.x, y = event.y }
			ya.emit("reveal", { file.url })
			ya.emit("plugin", { "context-menu" })
			return
		end

		local now = ya.time()
		local double = st.last_url == url and now - st.last_at < DOUBLE_CLICK
		st.last_url, st.last_at = not double and url or nil, now
		if double then
			ya.emit(file.cha.is_dir and "enter" or "open", { hovered = true })
		else
			entity_click(self, event, up)
		end
	end

	local current_click = Current.click
	function Current:click(event, up)
		if not up and event.is_right and not self._folder.window[event.y - self._area.y + 1] then
			st.at = { x = event.x, y = event.y, empty = true }
			ya.emit("plugin", { "context-menu" })
			return
		end
		return current_click(self, event, up)
	end
end

-- ── Helpers (async) ─────────────────────────────────────────────────────────────────────────────────

local function notify(level, s, ...)
	ya.notify { title = "Files", content = string.format(s, ...), level = level, timeout = 5 }
end

-- Starts a program that outlives Yazi. The YAZI_* variables would steer a Yazi opened from it.
local function launch(args)
	local status, err = Command("env")
		:arg({ "-u", "YAZI_REVEAL", "-u", "YAZI_TRASH", "setsid", "-f" })
		:arg(args)
		:stdin(Command.NULL)
		:stdout(Command.NULL)
		:stderr(Command.NULL)
		:status()
	if not status or not status.success then
		notify("error", "Could not start %s%s", args[1], err and ": " .. tostring(err) or "")
	end
end

local function output_of(cmd, args)
	local out = Command(cmd):arg(args):env("LC_ALL", "C"):stdin(Command.NULL):stderr(Command.NULL):output()
	return out and out.status.success and out.stdout or ""
end

local function is_archive(path) return ARCHIVES[(Url(path).ext or ""):lower()] or false end

local function all(list, fn)
	for _, v in ipairs(list) do
		if not fn(v) then
			return false
		end
	end
	return #list > 0
end

-- Apps registered for the file's type, the default one first
local function apps_for(url)
	local mime = output_of("gio", { "info", "-a", "standard::content-type", url })
		:match("standard::content%-type: (%S+)")
	if not mime then
		return {}
	end

	local ids, seen = {}, {}
	local function collect(type)
		local out = output_of("gio", { "mime", type })
		local function add(id)
			if id and not seen[id] then
				seen[id], ids[#ids + 1] = true, id
			end
		end
		add(out:match("^Default application for [^\n]-: ([^\n]+%.desktop)"))
		for id in out:gmatch("\n\t([^\n]+%.desktop)") do
			add(id)
		end
	end
	collect(mime)
	if mime:find("^text/") and mime ~= "text/plain" then
		collect("text/plain")
	end

	local dirs = { os.getenv("XDG_DATA_HOME") or HOME .. "/.local/share" }
	for dir in (os.getenv("XDG_DATA_DIRS") or "/usr/local/share:/usr/share"):gmatch("[^:]+") do
		dirs[#dirs + 1] = dir
	end

	local apps, names = {}, {}
	for _, id in ipairs(ids) do
		for _, dir in ipairs(dirs) do
			local path = dir .. "/applications/" .. id
			local f = io.open(path)
			if f then
				local entry = (f:read("a"):match("%[Desktop Entry%](.*)") or ""):gsub("\n%[.*", "")
				f:close()
				local name = entry:match("\nName=([^\n]+)")
				if name and not names[name] and not entry:find("\nTerminal=true") and not entry:find("\nHidden=true") then
					names[name], apps[#apps + 1] = true, { name = name, path = path }
				end
				break
			end
		end
	end
	return apps
end

-- fzf over every folder in the home directory
local function choose_folder(title)
	local permit = ui.hide()
	local child = Command("sh")
		:arg({
			"-c",
			[[fd --type d --absolute-path . "$HOME" | fzf --scheme=path --layout=reverse --header "$1"]],
			"sh",
			title .. " · type to search, Enter or double-click to choose, Esc to cancel",
		})
		:stdin(Command.INHERIT)
		:stdout(Command.PIPED)
		:stderr(Command.INHERIT)
		:spawn()
	local out = child and child:wait_with_output()
	permit:drop()
	local path = out and out.stdout:match("[^\r\n]+")
	return path and (path:gsub("(.)/$", "%1"))
end

-- Pastes into another folder through Yazi's own tasks (progress, no overwriting), then comes back
local function paste_into(dest, cwd)
	ya.emit("cd", { Url(dest), raw = true })
	ya.emit("paste", {})
	ya.emit("cd", { Url(cwd), raw = true })
end

-- ── Actions (async) ─────────────────────────────────────────────────────────────────────────────────

local run = {}

-- a built-in command, as { name, args }
function run.emit(_, arg) ya.emit(arg[1], arg[2] or {}) end

function run.open(c) ya.emit(c.is_dir and "enter" or "open", {}) end

function run.open_with(c, app)
	launch { "gio", "launch", app, table.unpack(c.targets) }
end

function run.terminal(_, dir) launch { "kitty", "--directory", dir } end

function run.rename(c)
	ya.emit("escape", { select = true })
	ya.emit("reveal", { Url(c.targets[1]) })
	ya.emit("rename", { hovered = true, cursor = c.is_dir and "end" or "before_ext" })
end

function run.paste_into(c) paste_into(c.targets[1], c.cwd) end

function run.transfer(c, arg)
	local dest = arg.dest or choose_folder(arg.cut and "Move to" or "Copy to")
	if not dest then
		return
	end
	for _, path in ipairs(c.targets) do
		local u, to = Url(path), Url(dest)
		if to:starts_with(u) then
			return notify("error", "Can't put “%s” inside itself", u.name)
		elseif arg.cut and u.parent == to then
			return notify("warn", "“%s” is already there", u.name)
		end
	end
	ya.emit("yank", { cut = arg.cut })
	paste_into(dest, c.cwd)
	if not arg.cut then
		ya.emit("unyank", {})
	end
end

function run.extract(c, arg)
	local dest = arg.dest or arg.choose and choose_folder("Extract to")
	if arg.choose and not dest then
		return
	end
	ya.emit("escape", { select = true })
	for i, path in ipairs(c.targets) do
		ya.task("plugin", {
			"extract",
			args = { path, dest or "", noisy = #c.targets == 1 },
			track = i == 1 and not dest,
		})
			:name("Extract " .. path)
			:spawn()
	end
end

function run.compress(c)
	local first, cwd = Url(c.targets[1]), Url(c.cwd)
	local name = #c.targets > 1 and "Archive" or c.is_dir and first.name or first.stem or first.name
	local out, n = cwd:join(name .. ".zip"), 1
	while fs.cha(out, false) do
		n = n + 1
		out = cwd:join(string.format("%s %d.zip", name, n))
	end
	ya.emit("escape", { select = true })
	ya.task("plugin", {
		"context-menu",
		args = { "zip", tostring(out), table.unpack(c.targets) },
		track = true,
	})
		:name("Compress to " .. out.name)
		:spawn()
end

function run.restore(c)
	ya.emit("escape", { select = true })
	output_of("ya", { "pub", "trash-restore", "--list", table.unpack(c.targets) })
end

function run.empty_trash()
	local ok, err = fs.trash.empty()
	if ok then
		ya.emit("refresh", {})
	else
		notify("error", "Could not empty the trash: %s", tostring(err))
	end
end

-- ── Menus (async) ───────────────────────────────────────────────────────────────────────────────────

local function emit(label, key, name, args)
	return { label = label, key = key, run = "emit", arg = { name, args } }
end

local sub = {}

local function places(title, action, arg_for, cwd)
	local items = {}
	for _, p in ipairs(PLACES) do
		local cha = p[2] ~= cwd and fs.cha(Url(p[2]))
		if cha and cha.is_dir then
			items[#items + 1] = { label = p[1], run = action, arg = arg_for(p[2]) }
		end
	end
	items[#items + 1] = SEP
	items[#items + 1] = { label = title, run = action, arg = arg_for(nil) }
	return items
end

function sub.move(c)
	return places("Choose folder…", "transfer", function(d) return { dest = d, cut = true } end, c.cwd)
end

function sub.copy(c)
	return places("Choose folder…", "transfer", function(d) return { dest = d, cut = false } end, c.cwd)
end

function sub.extract(c)
	return places("Choose folder…", "extract", function(d) return { dest = d, choose = not d } end, c.cwd)
end

function sub.open_with(c)
	local items = {}
	for _, app in ipairs(apps_for(c.targets[1])) do
		items[#items + 1] = { label = app.name, run = "open_with", arg = app.path }
	end
	if #items > 0 then
		items[#items + 1] = SEP
	end
	items[#items + 1] = emit("Other ways…", nil, "open", { interactive = true })
	return items
end

function sub.sort()
	local function by(label, key, reverse, mode)
		return {
			label = label,
			run = "sort",
			arg = { { "sort", { key, reverse = reverse } }, { "linemode", { mode } } },
		}
	end
	return {
		by("Name", "natural", "no", "size"),
		by("Newest first", "mtime", "yes", "mtime"),
		by("Oldest first", "mtime", "no", "mtime"),
		by("Largest first", "size", "yes", "size"),
		by("Type", "extension", "no", "size"),
	}
end

function run.sort(_, cmds)
	for _, cmd in ipairs(cmds) do
		ya.emit(cmd[1], cmd[2])
	end
end

function sub.delete()
	return {
		{ label = "Cancel" },
		emit("Delete forever", nil, "remove", { permanently = true, force = true }),
	}
end

function sub.empty_trash()
	return { { label = "Cancel" }, { label = "Delete everything in the trash", run = "empty_trash" } }
end

local function main_menu(c)
	local items = {}
	local function add(...)
		for _, it in ipairs { ... } do
			items[#items + 1] = it
		end
	end
	local n = #c.targets

	if c.trash then
		if n > 0 then
			add({ label = "Restore", key = "r", run = "restore" }, { label = "Delete forever", sub = "delete" }, SEP)
		end
		add({ label = "Empty trash", sub = "empty_trash" })
		return items
	end

	if n == 0 then
		add(
			emit("New folder", "n", "create", { dir = true }),
			emit("New file", "a", "create"),
			SEP
		)
		if c.yanked > 0 then
			add(emit("Paste", "p", "paste"), SEP)
		end
		add(
			emit("Select all", nil, "toggle_all", { state = "on" }),
			{ label = "Sort by", sub = "sort" },
			emit("Show/hide hidden files", ".", "hidden", { "toggle" })
		)
		if not c.virtual then
			add(SEP, { label = "Open terminal here", key = "t", run = "terminal", arg = c.cwd })
		end
		return items
	end

	add({ label = n > 1 and string.format("Open %d items", n) or "Open", key = "o", run = "open" })
	if c.is_dir then
		add(emit("Open in new tab", "t", "tab_create", { Url(c.targets[1]), raw = true }))
		if not c.virtual then
			add({ label = "Open in terminal", run = "terminal", arg = c.targets[1] })
		end
	elseif not c.virtual then
		add { label = "Open with", sub = "open_with" }
	end
	if not c.virtual and not c.is_dir and all(c.targets, is_archive) then
		add(SEP, { label = "Extract here", key = "e", run = "extract", arg = {} }, { label = "Extract to", sub = "extract" })
	end

	add(SEP, emit("Cut", "x", "yank", { cut = true }), emit("Copy", "y", "yank"))
	if c.yanked > 0 then
		add(c.is_dir and { label = "Paste into folder", key = "p", run = "paste_into" } or emit("Paste", "p", "paste"))
	end
	add({ label = "Move to", sub = "move" }, { label = "Copy to", sub = "copy" }, SEP)
	if n == 1 then
		add { label = "Rename", key = "r", run = "rename" }
	end
	if not c.virtual then
		add { label = "Compress to ZIP", key = "z", run = "compress" }
	end
	add(emit(n > 1 and "Copy paths" or "Copy path", "c", "copy", { "path" }), SEP)
	-- no question asked: the trash can give it back
	add(emit("Move to trash", "d", "remove", { force = true }))
	if n == 1 then
		add(SEP, emit("Properties", "i", "spot"))
	end
	return items
end

-- Shows a menu and waits; the chosen item, or nil
local function choose(items, x, y)
	local cands = {}
	local function bind(on, cmd) cands[#cands + 1] = { on = on, cmd = cmd } end
	for i, it in ipairs(items) do
		if it.key then
			bind(it.key, i)
		end
	end
	for on, cmd in pairs {
		["<Esc>"] = "quit",
		["<C-c>"] = "quit",
		q = "quit",
		["<Up>"] = "up",
		k = "up",
		["<Down>"] = "down",
		j = "down",
		["<Enter>"] = "pick",
		["<Right>"] = "pick",
		l = "pick",
	} do
		bind(on, cmd)
	end

	local rows = {}
	for i, it in ipairs(items) do
		rows[i] = { label = it.label, key = it.key, sub = it.sub, sep = it.sep }
	end
	local token = open_menu(rows, x, y)
	while true do
		local idx = ya.which { cands = cands, silent = true }
		local picked = advance(token, idx and cands[idx].cmd)
		if picked then
			return items[picked]
		elseif picked == false then
			return
		end
	end
end

function M:entry(job)
	if job.args[1] == "zip" then
		return self.zip(job)
	end

	local c = context()
	local items = main_menu(c)
	while true do
		local it = choose(items, c.x, c.y)
		if not it then
			return
		elseif it.sub then
			items = sub[it.sub](c)
		else
			return it.run and run[it.run](c, it.arg)
		end
	end
end

-- The task behind "Compress to ZIP": args are "zip", the archive, then the files
function M.zip(job)
	local out = Url(job.args[2])
	local output, err = Command("7z")
		:arg({ "a", "-tzip", "-spd", "-sccUTF-8", "--", table.unpack(job.args, 2) })
		:stdin(Command.NULL)
		:output()
	if not output then
		error("Failed to start 7z: " .. tostring(err))
	elseif not output.status.success then
		fs.remove("file", out)
		error(string.format("7z could not create %s:\n%s", out.name, output.stderr))
	end
	ya.emit("tasks:update_succeed", { job.id, urls = { out }, track = true })
end

return M
