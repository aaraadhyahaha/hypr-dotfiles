import { POWER, runPower, type PowerOp } from "../../../service/power"
import type { Item } from "../menu/types"
import { askPower } from "./PowerPanel"

// The session's rows, for the logo menu and the Control Center's Power submenu. Names and icons are POWER's.

const now = (op: PowerOp, key?: string): Item =>
  ({ kind: "item", icon: POWER[op].icon, text: POWER[op].text, key, act: () => void runPower(op) })
// these end the session or close apps: the power page opens on them and waits for the second press
const asks = (op: PowerOp, key?: string): Item =>
  ({ kind: "item", icon: POWER[op].icon, text: `${POWER[op].text}…`, key, act: () => askPower(op) })

export const LOCK = now("lock", "W L")
export const SLEEP = now("suspend")
export const LOG_OUT = asks("logout", "W M")
export const RESTART = asks("reboot")
export const SHUT_DOWN = asks("shutdown")
