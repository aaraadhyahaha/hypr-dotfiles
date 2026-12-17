require("git"):setup { order = 1500 }
require("smart-enter"):setup { open_multi = true }
require("context-menu"):setup() -- right-click menu, double click to open
require("drag-chip"):setup() -- the chip under the pointer while files are dragged out

-- One ink: icons take their row's colour instead of a colour per file type.
function Entity:icon()
	local icon = th.icon:match(self._file, { hovered = self._file.is_hovered })
	return icon and icon.text .. " " or ""
end

-- Set by the desktop shell (ags widget/files/Files.tsx) for what the command line can't say:
-- YAZI_REVEAL=<path> puts the cursor on a file or folder, YAZI_TRASH=1 starts in the trash.
local reveal = os.getenv("YAZI_REVEAL")
if reveal then
	ya.emit("reveal", { Url(reveal) })
elseif os.getenv("YAZI_TRASH") then
	ya.emit("plugin", { "trash" })
end
