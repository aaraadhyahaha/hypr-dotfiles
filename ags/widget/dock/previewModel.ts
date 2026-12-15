// When the window previews open, switch and close, and how big their cards are. Pure: the caller
// owns the one timer and the popover.
import { TIMING } from "./configModel.ts"

export type PreviewState = {
  over: string | null // the icon under the pointer, if it has previews
  open: string | null // whose previews are on screen
  inside: boolean // the pointer is in the popover
  muted: string | null // this icon was clicked: nothing more until the pointer leaves it
  sticky: boolean // opened from the menu: a click elsewhere closes it, not the pointer
  shrunk: boolean // a card just left, perhaps from under the pointer
}
export type PreviewEvent =
  /** the icon under the pointer changed; `outward`: the pointer is heading away from the dock */
  | { type: "hover"; key: string | null; outward: boolean }
  | { type: "enter" }
  | { type: "leave" }
  | { type: "shrink" }
  | { type: "show"; key: string }
  /** clicked, dragged, hidden, or the popover closed by itself */
  | { type: "dismiss"; key: string | null }
  | { type: "fire" }
/** timer: start one of that many ms, keep the running one, or cancel it */
export type PreviewStep = { state: PreviewState; timer: number | "keep" | "cancel" }

export const CLOSED: PreviewState = { over: null, open: null, inside: false, muted: null, sticky: false, shrunk: false }

export function step(s: PreviewState, e: PreviewEvent, t = TIMING): PreviewStep {
  const stay = (state: PreviewState): PreviewStep => ({ state, timer: "keep" })
  const now = (state: PreviewState): PreviewStep => ({ state, timer: "cancel" })
  if (e.type === "show") return now({ ...CLOSED, open: e.key, sticky: true })
  if (e.type === "dismiss") return now({ ...CLOSED, muted: e.key })
  if (s.sticky) return stay(s)
  if (e.type === "shrink") return stay({ ...s, shrunk: true })
  if (e.type === "enter") return now({ ...s, inside: true, over: null, shrunk: false })
  if (e.type === "leave") {
    if (!s.open) return stay({ ...s, inside: false })
    return { state: { ...s, inside: false, shrunk: false }, timer: s.shrunk ? t.previewShrunk : t.previewClose }
  }
  if (e.type === "fire") {
    // on an icon: its turn. On neither the icons nor the popover: done
    if (s.over) return now({ ...s, open: s.over })
    return s.inside ? now(s) : now({ ...s, open: null })
  }
  const muted = e.key === s.muted ? s.muted : null
  const key = e.key === muted ? null : e.key
  const next = { ...s, over: key, muted }
  if (s.inside) return stay({ ...next, over: null }) // the dock says the pointer left it after the popover said it arrived
  if (!s.open) return key ? { state: next, timer: t.preview } : now(next)
  if (key === s.open) return now(next)
  if (!key) return { state: next, timer: t.previewClose }
  // on its way to the popover the pointer may cross the next icon's corner
  return e.outward ? { state: next, timer: t.previewSwitch } : now({ ...next, open: key })
}

// ---------- cards ----------

export type Size = { w: number; h: number }
const HEIGHTS = [180, 150, 120]
const MIN_W = 132 // the title needs some room
const MAX_RATIO = 1.9

/** a window's picture at height `h`: its own shape, within limits (the rest is cut off) */
export function cardSize(win: Size, h: number): Size {
  const ratio = win.w > 0 && win.h > 0 ? win.w / win.h : 1.6
  return { w: Math.round(Math.min(h * MAX_RATIO, Math.max(MIN_W, h * ratio))), h }
}

/** the window scaled to cover a w×h picture */
export function cover(win: Size, box: Size): Size {
  if (!(win.w > 0 && win.h > 0)) return box
  const k = Math.max(box.w / win.w, box.h / win.h)
  return { w: Math.max(box.w, Math.round(win.w * k)), h: Math.max(box.h, Math.round(win.h * k)) }
}

/**
 * Lay the cards out as rows of window indexes. `extra`: what a card adds around its picture.
 * Beside a bottom dock the cards go in as few rows as possible, beside a side dock in as few columns.
 */
export function arrange(wins: Size[], room: Size, extra: Size, wide: boolean): { sizes: Size[]; rows: number[][] } {
  let last = { sizes: [] as Size[], rows: [] as number[][] }
  for (const h of HEIGHTS) {
    const sizes = wins.map((w) => cardSize(w, h))
    const width = (row: number[]) => row.reduce((sum, i) => sum + sizes[i].w + extra.w, 0)
    const all = wins.map((_, i) => i)
    const wrap = (n: number) => Array.from({ length: Math.ceil(all.length / n) }, (_, r) => all.slice(r * n, r * n + n))
    const fits = (rows: number[][]) => rows.every((r) => width(r) <= room.w) && rows.length * (h + extra.h) <= room.h
    const counts = all.map((i) => i + 1)
    const order = wide ? counts.reverse() : counts
    for (const n of order) {
      const rows = wrap(n)
      // shrink before wrapping, until there is nothing left to shrink
      if (!fits(rows) || (h !== HEIGHTS[HEIGHTS.length - 1] && (wide ? rows.length > 1 : n > 1))) continue
      const even = wrap(Math.ceil(all.length / rows.length)) // 4 + 4, not 7 + 1
      return { sizes, rows: fits(even) ? even : rows }
    }
    last = { sizes, rows: wrap(Math.max(1, Math.floor(room.w / (cardSize({ w: 16, h: 9 }, h).w + extra.w)))) }
  }
  return last
}
