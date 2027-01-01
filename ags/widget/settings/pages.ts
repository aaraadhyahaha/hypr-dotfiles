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
import { power } from "./pages/power"
import { focus } from "./pages/focus"
import { trackpad } from "./pages/trackpad"
import { about } from "./pages/about"

// a hairline between each in the sidebar
export const SECTIONS: Page[][] = [
  [wifi, bluetooth],
  [sound, display, appearance],
  [notifications, menubar, dock],
  [power, focus, trackpad],
  [about],
]

export const PAGES = SECTIONS.flat()
