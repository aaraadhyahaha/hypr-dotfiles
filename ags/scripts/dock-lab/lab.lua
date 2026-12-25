-- Nested Hyprland for developing the dock: the user's real look, animations and AGS layer
-- rules on a headless output, isolated runtime/state dirs and a private D-Bus. See start.sh.
-- the hypr/ folder of the same checkout as this script, so a worktree tests its own rules
package.path = os.getenv("DOCKLAB_HYPR") .. "/?.lua;" .. package.path

local mode = os.getenv("DOCKLAB_VISIBLE") == "1" and "preferred" or "1920x1080@60"
hl.monitor({ output = "", mode = mode, position = "auto", scale = os.getenv("DOCKLAB_SCALE") or "1" })
require("conf.look")
require("conf.animations")
require("conf.input") -- focus follows the same rules as in the session
require("conf.rules")
require("conf.shell")
require("conf.dock")
require("conf.float_blur")
require("conf.new_focus")
-- the lab runs Hyprland directly on purpose; keep its warning bar out of captures
hl.config({ misc = { disable_watchdog_warning = true } })

local lab = os.getenv("DOCKLAB_DIR")
hl.on("hyprland.start", function()
    hl.exec_cmd("dbus-run-session -- sh -c 'env > " .. lab .. "/session.env; exec sleep infinity'")
end)
