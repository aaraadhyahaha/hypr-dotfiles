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

/**
 * A w×h picture fitted in the icon square, and the app icon on the picture's bottom-right corner.
 * `scale`: the square's magnification. At rest (1) everything sits on even px, so it is drawn unfiltered.
 */
export function thumbRects(square: Rect, w: number, h: number, scale = 1): { picture: Rect; corner: Rect } {
  const size = square.w / scale
  const fit = Math.min(size / w, size / h)
  const pw = Math.max(2, evenSize(w * fit))
  const ph = Math.max(2, evenSize(h * fit))
  const px = 2 * Math.floor((size - pw) / 4)
  const py = 2 * Math.floor((size - ph) / 4)
  const c = cornerSize(size)
  const hang = evenSize(c / 4) // it reaches past the picture, never past the square
  const at = (x: number, y: number, rw: number, rh: number): Rect => ({
    x: square.x + x * scale,
    y: square.y + y * scale,
    w: rw * scale,
    h: rh * scale,
  })
  return {
    picture: at(px, py, pw, ph),
    corner: at(Math.min(px + pw + hang, size) - c, Math.min(py + ph + hang, size) - c, c, c),
  }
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
