import { createState } from "ags"
import AstalHyprland from "gi://AstalHyprland"

// True while the Desk is on screen (hypr/conf/desk.lua, Super+D): a quiet workspace, so the bar,
// the dock and notifications stay out of it.

const hypr = AstalHyprland.get_default()
const look = () => hypr.focusedWorkspace?.name === "desk"

const [onDesk, setOnDesk] = createState(look())
hypr.connect("notify::focused-workspace", () => setOnDesk(look()))

export { onDesk }
