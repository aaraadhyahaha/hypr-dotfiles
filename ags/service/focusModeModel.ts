// Pure logic for keeping floating windows clear of the bar and dock when leaving focus mode.
// Hyprland re-tiles tiled windows when a layer's exclusive zone returns, but leaves floating
// windows where they were (so one placed at y=12 during focus mode stays behind the bar).

export type Gaps = { top: number; right: number; bottom: number; left: number }
export type Rect = { x: number; y: number; w: number; h: number }

export type MonitorInfo = {
  id: number
  x: number
  y: number
  width: number // physical px
  height: number // physical px
  scale: number
  transform?: number
  reserved: [number, number, number, number] // [left, top, right, bottom], logical px
}

export type ClientInfo = {
  address: string
  monitor: number
  at: [number, number]
  size: [number, number]
  floating: boolean
  mapped: boolean
  hidden?: boolean
  fullscreen: number
  workspace?: { id?: number; name?: string }
}

export type ClampAction = {
  address: string
  x: number
  y: number
  w: number
  h: number
  move: boolean
  resize: boolean
}

export type SavedFloat = {
  monitor: number
  focus: Rect
  clamped: Rect
}

export type SavedFloats = Record<string, SavedFloat>

export type ClampResult = {
  action: ClampAction
  saved: SavedFloat
}

export type RestorePlan = {
  actions: ClampAction[]
  next: SavedFloats
}

const MIN_WORKSPACE = "special:dockmin"
// Tolerate minor fractional-scale rounding (e.g. 1.5x snapping exact logical coords by 1px).
const MATCH_TOL = 2

const clamp = (v: number, lo: number, hi: number) => (hi < lo ? lo : Math.max(lo, Math.min(v, hi)))

const isFiniteNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v)

const isRect = (v: unknown): v is Rect => {
  if (!v || typeof v !== "object") return false
  const r = v as Record<string, unknown>
  return isFiniteNum(r.x) && isFiniteNum(r.y) && isFiniteNum(r.w) && isFiniteNum(r.h) && r.w > 0 && r.h > 0
}

const near = (a: number, b: number) => Math.abs(a - b) <= MATCH_TOL

const rectMatches = (client: ClientInfo, rect: Rect) =>
  near(client.at[0], rect.x) &&
  near(client.at[1], rect.y) &&
  near(client.size[0], rect.w) &&
  near(client.size[1], rect.h)

const rectsOverlap = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y

/** Parse persisted focus-mode float entries, ignoring malformed JSON or invalid records. */
export function parseSavedFloats(text: string | null | undefined): SavedFloats {
  if (!text) return {}
  try {
    const raw = JSON.parse(text) as unknown
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {}
    const out: SavedFloats = {}
    for (const [address, value] of Object.entries(raw as Record<string, unknown>)) {
      if (!address || !value || typeof value !== "object") continue
      const entry = value as Record<string, unknown>
      if (!isFiniteNum(entry.monitor) || !isRect(entry.focus) || !isRect(entry.clamped)) continue
      out[address] = {
        monitor: entry.monitor,
        focus: { x: entry.focus.x, y: entry.focus.y, w: entry.focus.w, h: entry.focus.h },
        clamped: { x: entry.clamped.x, y: entry.clamped.y, w: entry.clamped.w, h: entry.clamped.h },
      }
    }
    return out
  } catch {
    return {}
  }
}

/** Parse Hyprland `general:gaps_out` CSS shorthand ("12", "12 16", "12 16 8", "12 16 8 20"). */
export function parseGapsOut(css: string | null | undefined): Gaps {
  const nums = (css ?? "")
    .trim()
    .split(/\s+/)
    .map(Number)
    .filter((n) => Number.isFinite(n) && n >= 0)
  if (nums.length === 1) return { top: nums[0], right: nums[0], bottom: nums[0], left: nums[0] }
  if (nums.length === 2) return { top: nums[0], right: nums[1], bottom: nums[0], left: nums[1] }
  if (nums.length === 3) return { top: nums[0], right: nums[1], bottom: nums[2], left: nums[1] }
  if (nums.length >= 4) return { top: nums[0], right: nums[1], bottom: nums[2], left: nums[3] }
  return { top: 0, right: 0, bottom: 0, left: 0 }
}

/** Monitor bounds in logical px (handles fractional scale and 90/270 deg rotation). */
export function monitorBounds(mon: MonitorInfo): Rect {
  const scale = mon.scale > 0 ? mon.scale : 1
  const rotated = (mon.transform ?? 0) % 2 === 1
  const pw = rotated ? mon.height : mon.width
  const ph = rotated ? mon.width : mon.height
  return { x: mon.x, y: mon.y, w: pw / scale, h: ph / scale }
}

/** Usable area inside the monitor's reserved strips and `gaps_out` (matches hypr/conf/binds.lua). */
export function monitorUsableArea(mon: MonitorInfo, gaps: Gaps): Rect {
  const b = monitorBounds(mon)
  const [rl, rt, rr, rb] = mon.reserved
  return {
    x: b.x + rl + gaps.left,
    y: b.y + rt + gaps.top,
    w: Math.max(0, b.w - rl - rr - gaps.left - gaps.right),
    h: Math.max(0, b.h - rt - rb - gaps.top - gaps.bottom),
  }
}

/** True when any monitor has a non-zero exclusive zone reserved. */
export const hasReserved = (monitors: MonitorInfo[]) => monitors.some((m) => m.reserved.some((r) => r > 0))

/**
 * If a floating window overlaps its monitor's reserved strip or extends off-screen, return the
 * move/resize that brings the offending axis back inside the usable area (`reserved + gaps_out`).
 * Windows already clear of every reserved strip and monitor edge are left untouched.
 */
export function clampFloat(client: ClientInfo, mon: MonitorInfo, gaps: Gaps): ClampAction | null {
  if (!client.floating || !client.mapped || client.hidden || client.fullscreen !== 0) return null
  if (client.workspace?.name === MIN_WORKSPACE) return null

  const b = monitorBounds(mon)
  const [rl, rt, rr, rb] = mon.reserved
  const area = monitorUsableArea(mon, gaps)
  const [cx, cy] = client.at
  const [cw, ch] = client.size

  const violatesX = cx < b.x + rl || cx + cw > b.x + b.w - rr
  const violatesY = cy < b.y + rt || cy + ch > b.y + b.h - rb
  if (!violatesX && !violatesY) return null

  let x = cx
  let y = cy
  let w = cw
  let h = ch

  if (violatesX && area.w > 0) {
    w = Math.floor(Math.min(cw, area.w))
    x = Math.round(clamp(cx, area.x, area.x + area.w - w))
  }
  if (violatesY && area.h > 0) {
    h = Math.floor(Math.min(ch, area.h))
    y = Math.round(clamp(cy, area.y, area.y + area.h - h))
  }

  const move = x !== cx || y !== cy
  const resize = w !== cw || h !== ch
  if (!move && !resize) return null
  return { address: client.address, x, y, w, h, move, resize }
}

export function floatsToClampPlan(clients: ClientInfo[], monitors: MonitorInfo[], gaps: Gaps): ClampResult[] {
  const byId = new Map(monitors.map((m) => [m.id, m]))
  const results: ClampResult[] = []
  for (const c of clients) {
    const mon = byId.get(c.monitor)
    if (!mon) continue
    const action = clampFloat(c, mon, gaps)
    if (!action) continue
    results.push({
      action,
      saved: {
        monitor: c.monitor,
        focus: { x: c.at[0], y: c.at[1], w: c.size[0], h: c.size[1] },
        clamped: { x: action.x, y: action.y, w: action.w, h: action.h },
      },
    })
  }
  return results
}

export function floatsToClamp(clients: ClientInfo[], monitors: MonitorInfo[], gaps: Gaps): ClampAction[] {
  return floatsToClampPlan(clients, monitors, gaps).map((r) => r.action)
}

/**
 * Compute restore moves/resizes when re-entering focus mode.
 * Restores any window that is still at its clamped geometry (within MATCH_TOL), consuming its entry.
 * Keeps entries for temporarily hidden/fullscreen/dock-minimized windows, and drops entries for
 * windows that were closed, tiled, moved to another monitor, or relocated by the user.
 */
export function planRestore(saved: SavedFloats, clients: ClientInfo[], monitors: MonitorInfo[]): RestorePlan {
  const clientsByAddr = new Map(clients.map((c) => [c.address, c]))
  const monitorsById = new Map(monitors.map((m) => [m.id, m]))
  const actions: ClampAction[] = []
  const next: SavedFloats = {}

  for (const [address, entry] of Object.entries(saved)) {
    const client = clientsByAddr.get(address)
    if (!client || !client.floating || !client.mapped) continue
    if (client.hidden || client.fullscreen !== 0 || client.workspace?.name === MIN_WORKSPACE) {
      next[address] = entry
      continue
    }
    if (client.monitor !== entry.monitor) continue
    if (!rectMatches(client, entry.clamped)) continue

    const mon = monitorsById.get(client.monitor)
    if (!mon) continue
    const target = entry.focus
    if (!rectsOverlap(target, monitorBounds(mon))) continue

    const [cx, cy] = client.at
    const [cw, ch] = client.size
    const move = target.x !== cx || target.y !== cy
    const resize = target.w !== cw || target.h !== ch
    if (move || resize) {
      actions.push({ address, x: target.x, y: target.y, w: target.w, h: target.h, move, resize })
    }
  }

  return { actions, next }
}
