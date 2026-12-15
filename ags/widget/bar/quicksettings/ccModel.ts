// Pure logic of the Control Center: which glass it may use, from Hyprland's IPC replies.
// "full" refracts the wallpaper, so it is only right over bare desktop.

// the parts of `j/clients` and `j/monitors` the decision reads
export type HyprClient = {
  at: number[] // logical, global
  size: number[]
  floating: boolean
  fullscreen: number
  mapped?: boolean
  hidden?: boolean
  pinned?: boolean
  workspace: { id: number }
}
export type HyprMonitor = {
  focused: boolean
  x: number
  y: number
  width: number // physical
  height: number
  scale: number
  transform: number // odd: turned by 90°
  reserved: number[] // left, top, right, bottom (top = the bar)
  activeWorkspace: { id: number }
  specialWorkspace: { name: string } // "" when none shows
}

// the popover's column: top-right, from just under the bar (logical px)
const COLUMN_W = 360
const COLUMN_H = 600

export function glassModeFor(
  clients: HyprClient[],
  monitors: HyprMonitor[],
): "regular" | "full" {
  const m = monitors.find((m) => m.focused)
  if (!m || m.specialWorkspace.name !== "") return "regular"

  const right = m.x + (m.transform % 2 ? m.height : m.width) / m.scale
  const left = right - COLUMN_W
  const top = m.y + m.reserved[1]
  const bottom = top + COLUMN_H

  const covered = clients.some((c) => {
    if (c.mapped === false || c.hidden) return false
    // a pinned window shows on every workspace
    if (c.workspace.id !== m.activeWorkspace.id && !c.pinned) return false
    const [x, y] = c.at
    const [w, h] = c.size
    const overlaps = x < right && x + w > left && y < bottom && y + h > top
    if (c.pinned) return overlaps
    return !c.floating || c.fullscreen > 0 || overlaps
  })
  return covered ? "regular" : "full"
}
