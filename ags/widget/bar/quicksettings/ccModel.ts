// Pure logic of the Control Center: which glass it may use, from Hyprland's IPC replies.
// "full" refracts the wallpaper, so it is only right over bare desktop: no window and no desktop
// widget under the column (it would paint wallpaper over them).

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
  name: string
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

// `j/layers`: each monitor's layer surfaces by level, logical and global
export type HyprLayers = Record<
  string,
  { levels: Record<string, { namespace: string; x: number; y: number; w: number; h: number }[]> }
>
export type Rect = { x: number; y: number; w: number; h: number }

// a popover's column: `right` px in from the monitor's right edge, down from just under the bar
// (logical px). Default: the Control Center's. `top`: it starts that far under the bar instead (a menu
// at the pointer, on the desktop's own layer).
export type Column = { right: number; w: number; h: number; top?: number }
const CC_COLUMN: Column = { right: 0, w: 360, h: 600 }

export function glassModeFor(
  clients: HyprClient[],
  monitors: HyprMonitor[],
  widgets: Rect[] = [], // the desktop widgets, relative to the desktop layer
  layers: HyprLayers = {},
  column = CC_COLUMN,
): "regular" | "full" {
  const m = monitors.find((m) => m.focused)
  if (!m || m.specialWorkspace.name !== "") return "regular"

  // the glass finds the desktop layer's place from the bar alone: next to another reserved edge (an
  // always-visible dock) it would refract the wrong part of the wallpaper
  const [rl, , rr, rb] = m.reserved
  if (column.top !== undefined && (rl || rr || rb)) return "regular"

  const right = m.x + (m.transform % 2 ? m.height : m.width) / m.scale - column.right
  const left = right - column.w
  const top = m.y + m.reserved[1] + (column.top ?? 0)
  const bottom = top + column.h
  const under = (x: number, y: number, w: number, h: number) =>
    x < right && x + w > left && y < bottom && y + h > top

  const desktop = Object.values(layers[m.name]?.levels ?? {})
    .flat()
    .find((l) => l.namespace === "desktop")
  if (desktop && widgets.some((w) => under(desktop.x + w.x, desktop.y + w.y, w.w, w.h)))
    return "regular"

  const covered = clients.some((c) => {
    if (c.mapped === false || c.hidden) return false
    // a pinned window shows on every workspace
    if (c.workspace.id !== m.activeWorkspace.id && !c.pinned) return false
    const [x, y] = c.at
    const [w, h] = c.size
    const overlaps = under(x, y, w, h)
    if (c.pinned) return overlaps
    return !c.floating || c.fullscreen > 0 || overlaps
  })
  return covered ? "regular" : "full"
}
