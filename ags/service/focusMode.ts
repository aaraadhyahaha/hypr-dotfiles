import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { MOTION } from "../widget/common/motion"
import { hyprDispatch } from "./hypr"
import { readText, saveText } from "./stateFile"
import {
  floatsToClampPlan,
  hasReserved,
  parseGapsOut,
  parseSavedFloats,
  planRestore,
  type ClientInfo,
  type MonitorInfo,
  type SavedFloats,
} from "./focusModeModel.ts"

// Focus mode (Super+F): only the windows stay. The bar, the dock and the desktop widgets leave the
// screen on every workspace, and notifications wait until it ends. Not saved: a new shell starts with everything shown.
// Floating windows clamped out from under the bar/dock remember where they sat in focus mode (for the
// current Hyprland session) so re-entering focus mode puts them back if they weren't moved meanwhile.

export const [focusMode, setFocusMode] = createState(false)
export const toggleFocusMode = () => setFocusMode(!focusMode.get())

const STATE = `${GLib.get_user_runtime_dir()}/ags-focus-floats.json`
let saved: SavedFloats = parseSavedFloats(readText(STATE))
let savedJson = JSON.stringify(saved)

function setSaved(next: SavedFloats) {
  saved = next
  const text = JSON.stringify(next)
  if (text === savedJson) return
  if (saveText(STATE, text, "focusMode: saved floats")) savedJson = text
}

// Hyprland re-tiles tiled windows when the bar/dock restore their exclusive zones, but leaves
// floating windows where they were. Pull any float overlapping a reserved strip back into the
// usable area (`reserved + gaps_out`) once the layers have committed.
const MAX_TRIES = 3
let prev = focusMode.get()
let timer = 0
let run = 0

async function clampFloats(id: number, attempt: number) {
  if (id !== run || focusMode.get()) return
  try {
    const [clientsJson, monitorsJson, gapsJson] = await Promise.all([
      execAsync(["hyprctl", "clients", "-j"]),
      execAsync(["hyprctl", "monitors", "-j"]),
      execAsync(["hyprctl", "getoption", "general:gaps_out", "-j"]),
    ])
    if (id !== run || focusMode.get()) return
    const monitors = JSON.parse(monitorsJson) as MonitorInfo[]
    if (!hasReserved(monitors)) {
      if (attempt < MAX_TRIES) schedule(id, attempt + 1)
      return
    }
    const clients = JSON.parse(clientsJson) as ClientInfo[]
    const gaps = parseGapsOut((JSON.parse(gapsJson) as { css?: string }).css)
    for (const { action: a, saved: entry } of floatsToClampPlan(clients, monitors, gaps)) {
      if (id !== run || focusMode.get()) return
      // Save before awaiting dispatch so toggling back mid-loop still restores this window.
      setSaved({ ...saved, [a.address]: entry })
      if (a.resize) {
        await hyprDispatch(
          `hl.dsp.window.resize({ x = ${a.w}, y = ${a.h}, window = "address:${a.address}" })`,
          ["resizewindowpixel", `exact ${a.w} ${a.h},address:${a.address}`],
        )
      }
      if (a.move) {
        await hyprDispatch(
          `hl.dsp.window.move({ x = ${a.x}, y = ${a.y}, window = "address:${a.address}" })`,
          ["movewindowpixel", `exact ${a.x} ${a.y},address:${a.address}`],
        )
      }
    }
  } catch (e) {
    console.error("focusMode: clamping floating windows failed", e)
  }
}

async function restoreFloats(id: number) {
  if (id !== run || !focusMode.get() || !Object.keys(saved).length) return
  try {
    const [clientsJson, monitorsJson] = await Promise.all([
      execAsync(["hyprctl", "clients", "-j"]),
      execAsync(["hyprctl", "monitors", "-j"]),
    ])
    if (id !== run || !focusMode.get()) return
    const clients = JSON.parse(clientsJson) as ClientInfo[]
    const monitors = JSON.parse(monitorsJson) as MonitorInfo[]
    const { actions, next } = planRestore(saved, clients, monitors)
    let pending: SavedFloats = { ...saved }
    const planned = new Set(actions.map((a) => a.address))
    for (const addr of Object.keys(pending)) {
      if (!(addr in next) && !planned.has(addr)) delete pending[addr]
    }
    setSaved(pending)
    for (const a of actions) {
      if (id !== run || !focusMode.get()) {
        setSaved(pending)
        return
      }
      pending = { ...pending }
      delete pending[a.address]
      if (a.move) {
        await hyprDispatch(
          `hl.dsp.window.move({ x = ${a.x}, y = ${a.y}, window = "address:${a.address}" })`,
          ["movewindowpixel", `exact ${a.x} ${a.y},address:${a.address}`],
        )
      }
      if (a.resize) {
        await hyprDispatch(
          `hl.dsp.window.resize({ x = ${a.w}, y = ${a.h}, window = "address:${a.address}" })`,
          ["resizewindowpixel", `exact ${a.w} ${a.h},address:${a.address}`],
        )
      }
    }
    setSaved(pending)
  } catch (e) {
    console.error("focusMode: restoring floating windows failed", e)
  }
}

function schedule(id: number, attempt: number) {
  if (timer) GLib.source_remove(timer)
  timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.base, () => {
    timer = 0
    clampFloats(id, attempt)
    return GLib.SOURCE_REMOVE
  })
}

focusMode.subscribe(() => {
  const now = focusMode.get()
  const left = prev && !now
  const entered = !prev && now
  prev = now
  run++
  if (timer) {
    GLib.source_remove(timer)
    timer = 0
  }
  if (left) schedule(run, 1)
  else if (entered) restoreFloats(run)
})
