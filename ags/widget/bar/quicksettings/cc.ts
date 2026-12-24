import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { createState } from "ags"
import AstalHyprland from "gi://AstalHyprland"
import { execAsync } from "ags/process"
import { timeout } from "ags/time"
import { readText } from "../../../service/stateFile"
import { awake } from "../../../service/caffeine"
import { prefs, updatePrefs } from "../../../service/prefs"
import { MOTION } from "../../common/motion"
import type { GlassMode } from "../glass/glass"
import { glassModeFor, type Column } from "./ccModel"
import { cellToPx, sizePx } from "../../desktop/layout"
import * as desktop from "../../desktop/store"

// Control Center state shared by its parts and the bar pill.

// the module grid: CELL px squares, GAP apart, four across
export const CELL = 72
export const GAP = 10
// corner radius of the media and slider cards: $cc-module-radius in _quicksettings.scss
export const CARD_RADIUS = 24

// popover visibility: parts poll and refresh only while it is open
export const [open, setOpen] = createState(false)

// what holds the Control Center: a popover of the glass pills, or a panel of the menu bar
export type Holder = { shown: () => boolean; show: () => void; hide: () => void }
let holder: Holder | null = null
export const setHolder = (h: Holder) => (holder = h)
export const setPopover = (p: Gtk.Popover) =>
  setHolder({ shown: () => p.visible, show: () => p.popup(), hide: () => p.popdown() })
export const closeCC = () => holder?.hide()
export const toggleCC = () => (holder?.shown() ? holder.hide() : holder?.show())
// open straight on a page; again closes it
export function togglePage(p: Page) {
  if (holder?.shown() && page.get() === p) return holder.hide()
  setPage(p)
  if (!holder?.shown()) holder?.show()
}

// which glass the popover wears, picked as it shows (ccModel.ts). Asked over Hyprland's socket:
// synchronous and spawns nothing, so the first frame already has it.
export const [glassMode, setGlassMode] = createState<GlassMode>("regular")
export const pickGlassMode = (column?: Column) => setGlassMode(glassModeUnder(column))

// the same for any popover under the bar, given the column it covers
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

// refresh on open, but only once the open motion has played: spawning a process from this
// 250MB process blocks for ~3ms each, and four of them before the first frame cost ~12ms.
// Use it for state that rarely changes behind our back; read sysfs directly for the rest.
export const afterOpen = (fn: () => void) =>
  open.subscribe(() => open.get() && timeout(MOTION.enter, fn))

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

// the popover shows the Control Center or one of its panels (a chevron swaps them);
// closing always returns to the Control Center
export type Page = "cc" | "wifi" | "bt" | "audio" | "power"
export const [page, setPage] = createState<Page>("cc")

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

// the bar pill's moon and cup. They widen the pill, and everything left of it would move, so while the
// Control Center is open the pill keeps its width and catches up once it closes.
export const [pillNight, setPillNight] = createState(nightOn.get())
export const [pillAwake, setPillAwake] = createState(awake.get())
const syncPill = () => {
  if (open.get()) return
  setPillNight(nightOn.get())
  setPillAwake(awake.get())
}
nightOn.subscribe(syncPill)
awake.subscribe(syncPill)
open.subscribe(syncPill)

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
