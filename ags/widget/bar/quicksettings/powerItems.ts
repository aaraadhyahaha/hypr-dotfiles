import { runPower } from "../../../service/power"
import type { Item } from "../menu/types"
import { togglePage } from "./cc"

// The session's rows, for the logo menu and the Control Center's Power submenu.

// these end the session or close apps: the power page asks before it does
const askPower = () => togglePage("power")

export const LOCK: Item = { kind: "item", icon: "lock", text: "Lock Screen", key: "W L", act: () => void runPower("lock") }
export const SLEEP: Item = { kind: "item", icon: "bedtime", text: "Sleep", act: () => void runPower("suspend") }
export const LOG_OUT: Item = { kind: "item", icon: "logout", text: "Log Out…", key: "W M", act: askPower }
export const RESTART: Item = { kind: "item", icon: "restart_alt", text: "Restart…", act: askPower }
export const SHUT_DOWN: Item = { kind: "item", icon: "power_settings_new", text: "Shut Down…", act: askPower }
