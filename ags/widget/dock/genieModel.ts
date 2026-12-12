// The genie effect as N textured strips: each strip is the whole window picture, clipped to
// one band, squeezed toward the icon. Strips nearest the dock lead, which makes the funnel.
import type { Position, Rect } from "./types.ts"

export type Strip = { clip: Rect; tex: Rect } // draw the texture at `tex`, clipped to `clip`

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp01 = (v: number) => Math.min(1, Math.max(0, v))
const swap = (r: Rect): Rect => ({ x: r.y, y: r.x, w: r.h, h: r.w })

/** t 0: the window as it is; t 1: poured into the icon */
export function strips(
  t: number,
  win: Rect,
  icon: Rect,
  n: number,
  position: Position,
  ease: (p: number) => number,
): Strip[] {
  const side = position !== "bottom" // side docks pour along x: compute transposed
  const from = side ? swap(win) : win
  const to = side ? swap(icon) : icon
  const along = ease(t)
  return Array.from({ length: n }, (_, i) => {
    const v0 = i / n
    const v1 = (i + 1) / n
    const lead = position === "left" ? 1 - (v0 + v1) / 2 : (v0 + v1) / 2
    const q = ease(clamp01(t * 1.6 - (1 - lead) * 0.6))
    const y0 = lerp(from.y + v0 * from.h, to.y + v0 * to.h, along)
    const y1 = lerp(from.y + v1 * from.h, to.y + v1 * to.h, along)
    const clip = { x: lerp(from.x, to.x, q), y: y0, w: lerp(from.w, to.w, q), h: y1 - y0 }
    const full = (y1 - y0) * n
    const tex = { x: clip.x, y: y0 - v0 * full, w: clip.w, h: full }
    return side ? { clip: swap(clip), tex: swap(tex) } : { clip, tex }
  })
}
