import GLib from "gi://GLib"
import { createState } from "ags"
import { readText, saveText } from "./stateFile"
import { normalize, parse, type Prefs } from "./prefsModel.ts"

// Saved at once, not debounced: Hyprland may reload and read it right after a change (hypr/conf/prefs.lua).
const FILE = `${GLib.get_user_state_dir()}/ags/settings.json`

const [prefs, setPrefs] = createState<Prefs>(parse(readText(FILE)))
export { prefs }

export function updatePrefs(patch: Partial<Prefs>) {
  setPrefs(normalize({ ...prefs.get(), ...patch }))
  saveText(FILE, JSON.stringify(prefs.get(), null, 2) + "\n", "prefs")
}
