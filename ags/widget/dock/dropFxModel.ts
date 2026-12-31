import type { Plan } from "./dropModel.ts"
import type { Ease } from "./rampModel.ts"
import type { Position, Rect } from "./types.ts"
import { clamp01 } from "../../service/values.ts"

// Numbers of the drop feedback, as designed in the plan's reference/trash-drop.html.

/** an icon that takes the dragged file grows to this */
export const SWELL = 1.25
/** the open lid reaches this far above the icon (of its size): the label clears it */
const LID_ROOM = 14 / 60

/** `swell`: the icon itself takes the file (a separator only marks the place) */
export type Target = { key: string; text: string; swell: boolean; lid: boolean }

/** what letting go does, in words */
export function dropText(plan: Plan, name: string | null): string | null {
  if (plan === "trash") return "Move to Trash"
  if (plan === "open" && name) return `Open in ${name}`
  if (plan === "stack") return "Add to Dock"
  return null
}

/** where the icon at `r` is once it is `side` large: it grows away from the screen edge */
export function swollen(position: Position, r: Rect, side: number): Rect {
  const s = Math.max(side, r.w)
  const x = position === "left" ? r.x : position === "right" ? r.x + r.w - s : r.x + r.w / 2 - s / 2
  const y = position === "bottom" ? r.y + r.h - s : r.y + r.h / 2 - s / 2
  return { x, y, w: s, h: s }
}

/** the rect the label keeps clear of: above an open lid on a bottom dock; beside the icon it isn't in the way */
export function labelAnchor(position: Position, full: Rect, lid: boolean): Rect {
  if (!lid || position !== "bottom") return full
  const room = full.h * LID_ROOM
  return { ...full, y: full.y - room, h: full.h + room }
}

export type Fall = { from: Rect; t0: number; over: number; into: number; lid: boolean }

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/**
 * A dropped file on its way into the icon `to`. With a lid: to above the open can (`over` ms), then
 * down into it (`into` ms; the can is drawn over it). Without: it shrinks into the icon and fades.
 */
export function fallAt(f: Fall, to: Rect, now: number, out: Ease, inn: Ease): { rect: Rect; opacity: number } {
  const part = (start: number, d: number) => (d > 0 ? clamp01((now - start) / d) : 1)
  const cx = to.x + to.w / 2
  const at = (x: number, y: number, k: number) => ({ x: x - (f.from.w * k) / 2, y: y - (f.from.h * k) / 2, w: f.from.w * k, h: f.from.h * k })
  const x0 = f.from.x + f.from.w / 2
  const y0 = f.from.y + f.from.h / 2
  if (!f.lid) {
    const t = inn(part(f.t0, f.into))
    return { rect: at(mix(x0, cx, t), mix(y0, to.y + to.h / 2, t), mix(1, 0.2, t)), opacity: 1 - t }
  }
  const above = to.y - to.h * 0.1
  const inside = to.y + to.h * 0.6
  if (now < f.t0 + f.over) {
    const t = out(part(f.t0, f.over))
    return { rect: at(mix(x0, cx, t), mix(y0, above, t), mix(1, 0.6, t)), opacity: 1 }
  }
  const t = inn(part(f.t0 + f.over, f.into))
  return { rect: at(cx, mix(above, inside, t), mix(0.6, 0.5, t)), opacity: 1 }
}
