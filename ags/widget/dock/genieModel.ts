// The minimize effects' arithmetic (Effect.ts draws it). The genie effect is the window's picture in N
// bands, each squeezed toward the icon; the bands nearest the dock lead, which makes the funnel.
import type { Position, Rect } from "./types.ts"

export type Strip = { clip: Rect; tex: Rect } // draw the texture at `tex`, clipped to `clip`
export type Ease = (t: number) => number

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const swap = (r: Rect): Rect => ({ x: r.y, y: r.x, w: r.h, h: r.w })

const SPREAD = 0.6 // how much of the movement the far end trails the dock end by
const KNEE = 0.15 // a band eases into its squeeze over this: a hard start would put a corner in the side

/** 0 until the band's turn, then up to 1, with no jump in speed where it starts */
const turn = (u: number) => (u <= 0 ? 0 : u < 2 * KNEE ? (u * u) / (4 * KNEE) : Math.min(1, u - KNEE))

/** how far a band is squeezed: `lead` 1 at the dock end of the window, 0 at the far end */
const squeeze = (t: number, lead: number, ease: Ease) => ease(turn(t * (1 + SPREAD + KNEE) - (1 - lead) * SPREAD))

export const ROW = 4 // numbers per band in funnel()'s buffer: along start, along end, cross start, cross size

/**
 * Write the funnel at `t` into `out` (`ROW` numbers per band) and return the number of bands; `tex` gets
 * the texture's start and size along the pour, the same for every band. Along is y for a bottom dock and
 * x for a side dock. `px` is device px per logical px: band boundaries land on whole device px, so no
 * seam or doubled line shows between them, and bands that came out alike are one. 0: the exact geometry.
 */
export function funnel(
  out: Float64Array,
  tex: Float64Array,
  t: number,
  win: Rect,
  icon: Rect,
  n: number,
  position: Position,
  ease: Ease,
  px: number,
): number {
  const side = position !== "bottom"
  const a0 = side ? win.x : win.y
  const aw = side ? win.w : win.h
  const c0 = side ? win.y : win.x
  const cw = side ? win.h : win.w
  const ia0 = side ? icon.x : icon.y
  const iaw = side ? icon.w : icon.h
  const ic0 = side ? icon.y : icon.x
  const icw = side ? icon.h : icon.w
  const along = ease(t)
  const start = lerp(a0, ia0, along)
  const size = lerp(aw, iaw, along)
  const alike = px ? 0.25 / px : -1
  let count = 0
  let from = px ? Math.round(start * px) / px : start
  tex[0] = from
  tex[1] = (px ? Math.round((start + size) * px) / px : start + size) - from
  for (let i = 0; i < n; i++) {
    const end = start + ((i + 1) / n) * size
    const to = px ? Math.round(end * px) / px : end
    if (px && to <= from) continue
    const mid = (i + 0.5) / n
    const q = squeeze(t, position === "left" ? 1 - mid : mid, ease)
    const x = lerp(c0, ic0, q)
    const w = lerp(cw, icw, q)
    const k = (count - 1) * ROW
    if (count && Math.abs(out[k + 2] - x) < alike && Math.abs(out[k + 3] - w) < alike) out[k + 1] = to
    else {
      out[count * ROW] = from
      out[count * ROW + 1] = to
      out[count * ROW + 2] = x
      out[count * ROW + 3] = w
      count++
    }
    from = to
  }
  return count
}

/** t 0: the window as it is; t 1: poured into the icon */
export function strips(t: number, win: Rect, icon: Rect, n: number, position: Position, ease: Ease): Strip[] {
  const side = position !== "bottom" // side docks pour along x: built transposed
  const out = new Float64Array(n * ROW)
  const tex = new Float64Array(2)
  const count = funnel(out, tex, t, win, icon, n, position, ease, 0)
  return Array.from({ length: count }, (_, i) => {
    const [a0, a1, x, w] = out.subarray(i * ROW, (i + 1) * ROW)
    const clip = { x, y: a0, w, h: a1 - a0 }
    const full = { x, y: tex[0], w, h: tex[1] }
    return side ? { clip: swap(clip), tex: swap(full) } : { clip, tex: full }
  })
}

/** does a side of funnel()'s bands move more than two px along for each px across? Then it needs a path */
export function shallow(bands: Float64Array, count: number): boolean {
  for (let k = ROW; k < count * ROW; k += ROW) {
    const rows = (bands[k + 1] - bands[k] + bands[k - ROW + 1] - bands[k - ROW]) / 2 // between their middles
    const left = bands[k + 2] - bands[k - ROW + 2]
    const right = left + bands[k + 3] - bands[k - ROW + 3]
    if (Math.max(Math.abs(left), Math.abs(right)) > 2 * rows) return true
  }
  return false
}

const STEP = 1.5 // device px: the outline's largest step between two bands
const BAND = 2 // device px: no band is thinner
export const MIN_STRIPS = 32

/** enough bands that the sides read as curves, not stairs, where they are steepest */
export function stripCount(win: Rect, icon: Rect, position: Position, px: number, ease: Ease, max: number): number {
  const side = position !== "bottom"
  const w = side ? swap(win) : win
  const i = side ? swap(icon) : icon
  const travel = Math.max(Math.abs(i.x - w.x), Math.abs(i.x + i.w - w.x - w.w)) * px
  let steepest = 0
  const du = 0.01
  for (let u = 0; u < 1 + KNEE; u += du) steepest = Math.max(steepest, (ease(turn(u + du)) - ease(turn(u))) / du)
  const want = Math.ceil((travel * steepest * SPREAD) / STEP)
  return Math.max(MIN_STRIPS, Math.min(max, want, Math.floor((Math.max(w.h, i.h) * px) / BAND)))
}

const HANDOVER = 0.8 // from here the picture gives way to what the dock draws there

/** 0: the window's picture alone; 1: the dock's icon or thumbnail alone */
export function handover(t: number): number {
  const u = clamp01((t - HANDOVER) / (1 - HANDOVER))
  return u * u * (3 - 2 * u)
}

/** the `scale` effect: one rect, and its corner radius along with it */
export function scaled(t: number, win: Rect, icon: Rect, radius: number, end: number, ease: Ease): { rect: Rect; radius: number } {
  const e = ease(t)
  return {
    rect: { x: lerp(win.x, icon.x, e), y: lerp(win.y, icon.y, e), w: lerp(win.w, icon.w, e), h: lerp(win.h, icon.h, e) },
    radius: lerp(radius, end, e),
  }
}

/**
 * The device px a window covers on its monitor, the way Hyprland rounds it: each edge on its own.
 * `at`, `size` and the monitor's origin are global logical px.
 */
export function devicePx(at: [number, number], size: [number, number], origin: { x: number; y: number }, scale: number): Rect {
  const x = Math.round((at[0] - origin.x) * scale)
  const y = Math.round((at[1] - origin.y) * scale)
  return {
    x,
    y,
    w: Math.round((at[0] - origin.x + size[0]) * scale) - x,
    h: Math.round((at[1] - origin.y + size[1]) * scale) - y,
  }
}

export type Seen = { address: string; at: [number, number]; size: [number, number]; floating: boolean; focus: number }

const meets = (a: Seen, b: Seen) =>
  a.at[0] < b.at[0] + b.size[0] && b.at[0] < a.at[0] + a.size[0] && a.at[1] < b.at[1] + b.size[1] && b.at[1] < a.at[1] + a.size[1]

/**
 * Does another window lie over `win`? The overlay would draw `win` on top of it. Floating windows lie
 * over tiled ones; among floating ones the focused window (`focus` 0) is on top.
 */
export const covered = (win: Seen, shown: Seen[]) =>
  shown.some((w) => w.address !== win.address && w.floating && (!win.floating || win.focus !== 0) && meets(w, win))

/** what Hyprland multiplies a window by: a rule's override replaces the configured opacity */
export const opacityOf = (value: number, override: boolean, configured: number) => clamp01(override ? value : value * configured)

/**
 * Is the first pixel of an uncompressed PNG opaque? Only that pixel is stored as it is, whatever filter
 * its row got, so it is read without decoding. A translucent window (a terminal) is translucent there.
 * Anything unexpected answers no, which only costs the decode.
 */
export function opaqueCorner(b: Uint8Array): boolean {
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
  if (b.length < 33 || u32(12) !== 0x49484452 || b[24] !== 8) return false // IHDR, 8 bit
  if (b[25] === 2) return true // RGB: no alpha at all
  if (b[25] !== 6) return false
  let o = 8
  while (o + 8 <= b.length && u32(o + 4) !== 0x49444154) o += u32(o) + 12 // up to IDAT
  const block = o + 8 + 2 // past the zlib header
  if (block + 10 > b.length || b[block] & 0b110) return false // not a stored block
  return b[block + 9] === 255 // block header (5), filter byte, R G B A
}

/** size and pixel offset of a binary PPM with 8 bit channels, from its first bytes */
export function ppmHeader(b: Uint8Array): { w: number; h: number; offset: number } | null {
  const m = String.fromCharCode(...b.subarray(0, 40)).match(/^P6\s+(\d+)\s+(\d+)\s+255\s/)
  return m && { w: Number(m[1]), h: Number(m[2]), offset: m[0].length }
}
