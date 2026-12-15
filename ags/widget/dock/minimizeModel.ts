// Which windows the dock hid, and where they came from. Persisted in $XDG_RUNTIME_DIR so an
// AGS restart keeps them; the windows themselves are the source of truth (reconcile).
import { MIN_WORKSPACE } from "./groupModel.ts"
import { evenSize } from "./configModel.ts"
import type { Rect } from "./types.ts"

// origin 0: unknown, restore here. hidden: the app was hidden, so no thumbnail in the dock
export type MinRecord = { origin: number; at: number; hidden?: boolean }
export type MinState = Record<string, MinRecord>
/** a record is kept this long while its window is still on the way to the hidden workspace */
export const IN_FLIGHT = 2000

export const record = (s: MinState, address: string, origin: number, now: number, hidden = false): MinState => ({
  ...s,
  [address]: hidden ? { origin, at: now, hidden } : { origin, at: now },
})

export function forget(s: MinState, address: string): MinState {
  const next = { ...s }
  delete next[address]
  return next
}

export function reconcile(s: MinState, windows: { address: string; workspace: string }[], now: number): MinState {
  const hidden = new Set(windows.filter((w) => w.workspace === MIN_WORKSPACE).map((w) => w.address))
  const alive = new Set(windows.map((w) => w.address))
  const next: MinState = {}
  for (const [a, r] of Object.entries(s))
    if (hidden.has(a) || (alive.has(a) && now - r.at < IN_FLIGHT)) next[a] = r
  // hidden without a record (a lost state file): still show it, or it could never come back
  for (const a of hidden) next[a] ??= { origin: 0, at: now }
  return next
}

/** what a click on an app with no window on screen brings back: that window, or every window of a hidden app */
export function restoreSet(s: MinState, windows: string[], address: string): string[] {
  return s[address]?.hidden ? windows.filter((a) => a === address || s[a]?.hidden) : [address]
}

const CORNER = 0.4 // the app icon on a thumbnail, of the icon square
export const cornerSize = (size: number) => evenSize(size * CORNER)

// The whole window would be an unreadable strip at icon size. The tile shows a square of it, from the
// top left: that is where a window's title, first lines and sidebar are.
const ZOOM = 0.6 // of the window's shorter side
export function thumbCrop(w: number, h: number): { x: number; y: number; side: number } {
  return { x: 0, y: 0, side: Math.max(1, Math.round(Math.min(w, h) * ZOOM)) }
}

const INSET = 2 // the icon theme's tiles leave this much of a 48px square empty

/**
 * Where a thumbnail's picture and its app icon go in the icon square. `scale`: the square's
 * magnification. At rest (1) both land on physical px (`dpr`), so they are drawn unfiltered.
 */
export function thumbRects(square: Rect, scale: number, dpr: number): { picture: Rect; corner: Rect } {
  const size = square.w / scale
  const inset = (size * INSET) / 48
  const c = cornerSize(size)
  const snap = (v: number) => (scale === 1 ? Math.round(v * dpr) / dpr : v)
  const at = (off: number, side: number): Rect => ({
    x: snap(square.x + off * scale),
    y: snap(square.y + off * scale),
    w: snap(side * scale),
    h: snap(side * scale),
  })
  return { picture: at(inset, size - 2 * inset), corner: at(size - c, c) }
}

/** oldest first */
export const ordered = (s: MinState) => Object.keys(s).sort((a, b) => s[a].at - s[b].at || a.localeCompare(b))

export function parseMin(text: string | null): MinState {
  try {
    const raw = JSON.parse(text ?? "{}")
    const out: MinState = {}
    for (const [a, r] of Object.entries(raw ?? {}) as [string, MinRecord][])
      if (typeof r?.origin === "number" && typeof r?.at === "number")
        out[a] = r.hidden === true ? { origin: r.origin, at: r.at, hidden: true } : { origin: r.origin, at: r.at }
    return out
  } catch {
    return {}
  }
}
