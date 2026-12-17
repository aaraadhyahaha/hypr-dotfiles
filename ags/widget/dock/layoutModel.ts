// Dock geometry. Everything is in (main, cross) coordinates: `main` runs along the dock,
// `cross` is the distance from the screen edge the dock lives on. toRect maps to surface x/y.
import { evenSize } from "./configModel.ts"
import type { Position, Rect } from "./types.ts"

/** magnification reaches this many icon sizes either side of the pointer */
export const SPREAD = 3
/** room kept free at both ends of the screen */
export const END_MARGIN = 12
/** room beyond the icons for the name label */
export const LABEL_SPACE = 40

export type Slot = { key: string; sep?: boolean; presence?: number; grow?: number } // presence 0..1: appearing/leaving; grow: scaled to at least this
export type Placed = { key: string; sep: boolean; start: number; size: number; scale: number; presence: number }
export type Layout = { start: number; end: number; gap: number; items: Placed[] } // start/end: the body

export type Metrics = { pad: number; gap: number; sep: number; edge: number; radius: number }

export function metricsFor(iconSize: number): Metrics {
  const pad = Math.max(6, evenSize(iconSize / 8))
  return {
    pad,
    gap: Math.max(2, evenSize(iconSize / 12)),
    sep: Math.max(10, evenSize(iconSize / 4)),
    edge: 6, // body to screen edge
    radius: pad + evenSize(iconSize / 4),
  }
}

export const thickness = (iconSize: number) => iconSize + 2 * metricsFor(iconSize).pad

export const bell = (t: number) => (Math.abs(t) < 1 ? (1 + Math.cos(Math.PI * t)) / 2 : 0)

/**
 * pointer: main-axis position, or null. strength 0..1 ramps magnification in and out.
 * The rest point under the pointer stays under the pointer while its neighbours spread.
 */
export function layout(
  slots: Slot[],
  iconSize: number,
  length: number,
  pointer: number | null = null,
  strength = 0,
  max = 1,
): Layout {
  const m = metricsFor(iconSize)
  const base = slots.map((s) => (s.sep ? m.sep : iconSize))
  const p = slots.map((s) => s.presence ?? 1)
  const rest = slots.map((_, i) => (base[i] + m.gap) * p[i]) // cell = half gap + item + half gap
  const restLen = rest.reduce((a, b) => a + b, 0)
  const origin = (length - restLen) / 2

  const amp = pointer === null ? 0 : (max - 1) * strength
  const u = pointer === null ? 0 : pointer - origin
  let at = 0
  const bare = slots.map((s, i) => {
    const centre = at + rest[i] / 2
    at += rest[i]
    return s.sep || amp === 0 ? 1 : 1 + amp * bell((u - centre) / (SPREAD * iconSize))
  })
  const scale = slots.map((s, i) => (s.sep ? 1 : Math.max(bare[i], s.grow ?? 1)))
  const cell = slots.map((_, i) => (base[i] * scale[i] + m.gap) * p[i])
  // what `grow` added goes half to each side, so a grown item keeps its centre
  const extra = slots.reduce((a, _, i) => a + base[i] * (scale[i] - bare[i]) * p[i], 0)
  const len = cell.reduce((a, b) => a + b, 0)

  // where the pointer's rest point lands after magnification; the row shifts to cancel that
  let start = origin
  if (extra > 0) start -= extra / 2
  if (amp !== 0 && u > 0) {
    let before = 0
    let beforeNew = 0
    let mapped = len + (u - restLen)
    for (let i = 0; i < slots.length; i++) {
      if (u <= before + rest[i] && rest[i] > 0) {
        mapped = beforeNew + ((u - before) / rest[i]) * cell[i]
        break
      }
      before += rest[i]
      beforeNew += cell[i]
    }
    start = origin + u - mapped
  }

  let x = start
  const items = slots.map((s, i): Placed => {
    const item = {
      key: s.key,
      sep: !!s.sep,
      start: x + (m.gap * p[i]) / 2,
      size: base[i] * scale[i] * p[i],
      scale: scale[i],
      presence: p[i],
    }
    x += cell[i]
    return item
  })
  return { start: start + m.gap / 2 - m.pad, end: x - m.gap / 2 + m.pad, gap: m.gap, items }
}

/** the item under `main` (gaps split in half), or -1 */
export function hitTest(l: Layout, main: number): number {
  return l.items.findIndex((i) => {
    const half = (l.gap * i.presence) / 2
    return i.presence > 0 && main >= i.start - half && main < i.start + i.size + half
  })
}

/** the largest even icon size ≤ want at which the magnified dock still fits */
export function fitIconSize(slots: Slot[], want: number, length: number, max: number): number {
  for (let s = evenSize(want); s > 16; s -= 2) {
    const l = layout(slots, s, length)
    if (l.end - l.start + (max - 1) * SPREAD * s <= length - 2 * END_MARGIN) return s
  }
  return 16
}

/** the surface's size across the dock: room for magnified or bouncing icons plus a label */
export function envelope(iconSize: number, max: number): number {
  const m = metricsFor(iconSize)
  return m.edge + m.pad + Math.ceil(iconSize * Math.max(max, 1.5)) + LABEL_SPACE
}

export function toRect(
  position: Position,
  surfaceW: number,
  surfaceH: number,
  main: number,
  cross: number,
  mainSize: number,
  crossSize: number,
): Rect {
  if (position === "left") return { x: cross, y: main, w: crossSize, h: mainSize }
  if (position === "right") return { x: surfaceW - cross - crossSize, y: main, w: crossSize, h: mainSize }
  return { x: main, y: surfaceH - cross - crossSize, w: mainSize, h: crossSize }
}

export function toAxes(position: Position, surfaceW: number, surfaceH: number, x: number, y: number) {
  if (position === "left") return { main: y, cross: x }
  if (position === "right") return { main: y, cross: surfaceW - x }
  return { main: x, cross: surfaceH - y }
}

/** snap a rest coordinate to physical pixels (crisp icons at fractional scale) */
export const snap = (v: number, scale: number) => Math.round(v * scale) / scale

/**
 * A square icon on whole physical pixels, `px` of them a side, so a px×px texture is drawn unfiltered.
 * The edge facing the screen edge is the one that is rounded: icons of different sizes keep one baseline.
 */
export function pixelRect(position: Position, r: Rect, scale: number): { rect: Rect; px: number } {
  const px = Math.round(r.w * scale)
  const far = (at: number, side: number) => (Math.round((at + side) * scale) - px) / scale
  const side = px / scale
  return {
    px,
    rect: {
      x: position === "right" ? far(r.x, r.w) : snap(r.x, scale),
      y: position === "bottom" ? far(r.y, r.h) : snap(r.y, scale),
      w: side,
      h: side,
    },
  }
}
