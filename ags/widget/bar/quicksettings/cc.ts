import GLib from "gi://GLib"
import { createState } from "ags"
import AstalHyprland from "gi://AstalHyprland"
import { execAsync } from "ags/process"
import { readText } from "../../../service/stateFile"
import { prefs, updatePrefs } from "../../../service/prefs"
import type { GlassMode } from "../glass/glass"
import { glassModeFor, type Column } from "./ccModel"
import { cellToPx, sizePx } from "../../desktop/layout"
import * as desktop from "../../desktop/store"

// Control Center state shared by its parts.

// the module grid: CELL px squares, GAP apart, four across
export const CELL = 72
export const GAP = 10
// corner radius of a card: $cc-module-radius in _quicksettings.scss
export const CARD_RADIUS = 24

// the Control Center is a menu, and the power page takes its place under the same title. Closing always
// returns to the menu
export type Page = "cc" | "power"
export const [page, setPage] = createState<Page>("cc")

// what opens and closes them: the menu bar (status/toggle.ts)
export type Holder = { toggle: (p: Page) => void; hide: () => void }
let holder: Holder | null = null
export const setHolder = (h: Holder) => (holder = h)
export const closeCC = () => holder?.hide()
// open on a page; again closes it
export const togglePage = (p: Page) => holder?.toggle(p)

// Which glass something wears, given the column it covers (ccModel.ts). Asked over Hyprland's socket:
// synchronous and spawns nothing, so the first frame already has it.
export function glassModeUnder(column?: Column): GlassMode {
  try {
    const hypr = AstalHyprland.get_default()
    const ask = (what: string) => JSON.parse(hypr.message(what))
    const grid = desktop.getGrid()
    const widgets = desktop.items
      .get()
      .map((it) => ({ ...cellToPx(grid, it.col, it.row), ...sizePx(it.size, grid) }))
    return glassModeFor(ask("j/clients"), ask("j/monitors"), widgets, ask("j/layers"), column)
  } catch (e) {
    console.error(`cc: ${e}`)
    return "regular" // safe over anything
  }
}

// a sysfs/procfs file, trimmed; null when it can't be read
export const readSys = (path: string): string | null => readText(path)?.trim() ?? null

// entries of a directory, sorted; [] when it doesn't exist
export function listDir(path: string): string[] {
  try {
    const dir = GLib.Dir.open(path, 0)
    const names: string[] = []
    for (let n = dir.read_name(); n !== null; n = dir.read_name()) names.push(n)
    dir.close()
    return names.sort()
  } catch {
    return []
  }
}

// shell out, resolving "" on failure: a missing tool shouldn't throw into the UI
// (execAsync throws synchronously when the binary doesn't exist)
export async function run(cmd: string | string[]) {
  try {
    return await execAsync(cmd)
  } catch (e) {
    console.error(`cc: ${e}`)
    return ""
  }
}

// night light: hyprsunset is ours to start and stop, so track it here and re-check on open
export const [nightOn, setNightOn] = createState(false)

export const checkNight = () =>
  run(["sh", "-c", "pgrep -x hyprsunset >/dev/null && echo 1 || echo 0"]).then((o) =>
    setNightOn(o.trim() === "1"),
  )

export function setNight(on: boolean) {
  setNightOn(on)
  run(["sh", "-c", on ? `setsid hyprsunset -t ${prefs.get().nightK} >/dev/null 2>&1 &` : "pkill -x hyprsunset"])
}

export const toggleNight = () => setNight(!nightOn.get())

// a running hyprsunset takes the new warmth over its socket, so the screen never flashes back
export function setNightK(k: number) {
  updatePrefs({ nightK: k })
  if (nightOn.get()) run(["hyprctl", "hyprsunset", "temperature", String(prefs.get().nightK)])
}

checkNight()

// grayscale: a Hyprland screen shader, set live with `hyprctl eval`. The choice persists in
// GRAY_FILE, which hypr/conf/look.lua reads so reloads and reboots keep it; the live state is
// still read back from Hyprland on open rather than trusted.
const GRAY_FILE = `${GLib.get_home_dir()}/.cache/grayscale`
const GRAY_SHADER = `${GLib.get_home_dir()}/.config/hypr/shaders/grayscale.frag`
export const [grayOn, setGrayOn] = createState(false)

export const checkGray = () =>
  run(["hyprctl", "getoption", "decoration:screen_shader"]).then((o) =>
    setGrayOn(o.includes("grayscale.frag")),
  )

export function setGray(on: boolean) {
  setGrayOn(on)
  GLib.file_set_contents(GRAY_FILE, on ? "1" : "0")
  run(["hyprctl", "eval", `hl.config({ decoration = { screen_shader = '${on ? GRAY_SHADER : ""}' } })`])
}

export const toggleGray = () => setGray(!grayOn.get())

checkGray()

// airplane = every radio soft-blocked (read from sysfs: cheap enough to run as the CC opens)
export const [planeOn, setPlaneOn] = createState(false)

export const checkPlane = () =>
  setPlaneOn(listDir("/sys/class/rfkill").every((d) => readSys(`/sys/class/rfkill/${d}/soft`) !== "0"))

export function setPlane(on: boolean) {
  setPlaneOn(on)
  run(["rfkill", on ? "block" : "unblock", "all"]).then(checkPlane)
}

checkPlane()
