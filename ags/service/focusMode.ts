import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { MOTION } from "../widget/common/motion"
import { hyprDispatch } from "./hypr"
import { floatsToClamp, hasReserved, parseGapsOut, type ClientInfo, type MonitorInfo } from "./focusModeModel.ts"

// Focus mode (Super+F): only the windows stay. The bar, the dock and the desktop widgets leave the
// screen on every workspace, and notifications wait until it ends. Not saved: a new shell starts with everything shown.

export const [focusMode, setFocusMode] = createState(false)
export const toggleFocusMode = () => setFocusMode(!focusMode.get())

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
    for (const a of floatsToClamp(clients, monitors, gaps)) {
      if (id !== run || focusMode.get()) return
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
  prev = now
  run++
  if (timer) {
    GLib.source_remove(timer)
    timer = 0
  }
  if (left) schedule(run, 1)
})
