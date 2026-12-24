// The pages of the Settings app, in sidebar order
import type { Page } from "./types"
import { wifi } from "./pages/wifi"
import { bluetooth } from "./pages/bluetooth"
import { sound } from "./pages/sound"
import { display } from "./pages/display"
import { appearance } from "./pages/appearance"
import { notifications } from "./pages/notifications"
import { dock } from "./pages/dock"
import { menubar } from "./pages/menubar"
import { MENUBAR } from "../bar/menubar/config"
import { power } from "./pages/power"
import { focus } from "./pages/focus"
import { trackpad } from "./pages/trackpad"

export const PAGES: Page[] = [wifi, bluetooth, sound, display, appearance, notifications, ...(MENUBAR.enabled ? [menubar] : []), dock, power, focus, trackpad]
