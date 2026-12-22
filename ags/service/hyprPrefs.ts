import { execAsync } from "ags/process"
import { prefs, updatePrefs } from "./prefs"
import type { Prefs } from "./prefsModel.ts"

// Display and input preferences: saved, then told to the running Hyprland. After a reload
// hypr/conf/{monitors,input}.lua read the same saved values themselves (conf/prefs.lua).
const evalLua = (lua: string) => execAsync(["hyprctl", "eval", lua]).catch(console.error)

export function setScale(scale: number) {
  updatePrefs({ scale })
  evalLua(`hl.monitor({ output = "eDP-1", mode = "preferred", position = "auto", scale = "${prefs.get().scale}" })`)
}

export function setInput(patch: Partial<Pick<Prefs, "pointerSpeed" | "naturalScroll">>) {
  updatePrefs(patch)
  const p = prefs.get()
  if ("pointerSpeed" in patch) evalLua(`hl.config({ input = { sensitivity = ${p.pointerSpeed} } })`)
  if ("naturalScroll" in patch) evalLua(`hl.config({ input = { touchpad = { natural_scroll = ${p.naturalScroll} } } })`)
}
