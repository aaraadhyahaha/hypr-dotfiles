import GLib from "gi://GLib"
import { prefs } from "./prefs"
import { noticeDue, soundArgv, type Sound } from "./soundModel.ts"

const DIR = `${GLib.get_user_config_dir()}/ags/assets/sounds`
let lastNotice = 0

/** plays one of Tacet's sounds, unless they are off in Settings */
export function playSound(name: Sound) {
  if (!prefs.get().sounds) return
  if (name === "notice") {
    const now = Date.now()
    if (!noticeDue(lastNotice, now)) return
    lastNotice = now
  }
  try {
    GLib.spawn_async(null, soundArgv(DIR, name), null, GLib.SpawnFlags.SEARCH_PATH, null)
  } catch (e) {
    console.error("sound: can't play", e)
  }
}
