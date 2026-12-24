import GLib from "gi://GLib"
import { reloadIdle } from "./caffeine"
import { idleConfig } from "./idleModel.ts"
import { prefs, updatePrefs } from "./prefs"
import type { Prefs } from "./prefsModel.ts"
import { saveText } from "./stateFile"

const FILE = `${GLib.get_user_state_dir()}/ags/hypridle.conf`

export function setIdle(patch: Partial<Pick<Prefs, "dimAfter" | "lockAfter" | "sleepAfter">>) {
  updatePrefs(patch)
  if (!saveText(FILE, idleConfig(prefs.get()), "idle")) return
  reloadIdle()
}
