import { EASE, LIFT, MOTION } from "../common/motion"
import { done, retarget, still, valueAt } from "./rampModel.ts"
import type { Ramp } from "./rampModel.ts"
import { LABEL_SPACE, metricsFor, thickness, toAxes } from "./layoutModel.ts"
import type { Slot } from "./layoutModel.ts"
import { dropIndex, isRemoval, placeGaps, resizedSize } from "./reorderModel.ts"
import type { Item, Position, Rect } from "./types.ts"

// What the dock remembers while one of its icons or separators is being dragged. The controller
// owns the gestures and the frame; this holds the drag's state and answers geometry questions
// (where the lifted icon is, which placeholders stand in the row). No GTK in here.
//
// Reorder: the dragged icon leaves the row and follows the pointer (a "ghost", drawn last). Its
// place in the row is a placeholder slot; when the drop index changes the old placeholder fades out
// and a new one grows (`MOTION.base`, same easing both ways, so the row's length stays constant).
// Resize: only `want` is kept; the controller paints the dock at that size.
// Drop: an app dragged in from outside (the launcher, a .desktop file). It has no ghost (the system
// draws the drag icon); the placeholder slot shows where it would be pinned, and an app that is
// already in the row steps out of it, as in a reorder.

type Pt = { x: number; y: number }
type Gap = { index: number; ramp: Ramp }
type Settle = { t0: number; dur: number; from: Rect; fromScale: number; to: Rect | null }
export type Ghost = { rect: Rect; scale: number; opacity: number }

/** room kept beside the dragged icon for the "Remove" label (the label sits above it on a bottom dock) */
const SIDE_ROOM = 100

const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const clamp = (v: number, lo: number, hi: number) => Math.min(Math.max(v, lo), Math.max(lo, hi))

export class DockDrag {
  /** what is being dragged; null while nothing is */
  kind: "reorder" | "resize" | "drop" | null = null
  key = ""
  item: Item | null = null
  /** resize: the icon size the pointer has reached (even, clamped) */
  want = 0

  private position: Position = "bottom"
  private size = 48 // the rest icon size when the drag began
  private grab: Pt = { x: 0, y: 0 } // pointer offset from the icon's centre, in icon sizes
  private s0 = 1 // the icon's scale when it was picked up (magnified)
  private at: Pt = { x: 0, y: 0 }
  private centres: number[] = [] // main-axis centres of the other icons, as they were at pick-up
  private index = 0
  private away = false // far enough from the dock that letting go removes it
  private removable = false // ...if it is pinned: otherwise it only slides back
  private gaps: Gap[] = []
  private start = 0 // resize: size at the press
  private cross0 = 0 // resize: pointer distance from the screen edge at the press
  private last: Ghost | null = null
  private settle: Settle | null = null
  private hidden = "" // its row slot is not painted while the ghost settles into it

  private ms: (d: number) => number

  /** `ms`: a duration in ms, or 0 when GTK animations are off */
  constructor(ms: (d: number) => number) {
    this.ms = ms
  }

  get active() {
    return this.kind !== null
  }

  get resizing() {
    return this.kind === "resize"
  }

  /** the drop index, or -1 while it is dragged off the dock */
  get dropAt() {
    return (this.kind === "reorder" || this.kind === "drop") && !this.away ? this.index : -1
  }

  /** a resize drag that ended where it started changes nothing */
  get resized() {
    return this.kind === "resize" && this.want !== this.start
  }

  /** letting go would take it off the dock's row (an unpinned running app slides back in) */
  get removal() {
    return this.kind === "reorder" && this.away
  }

  /** letting go would unpin it: what the "Remove" label announces */
  get removes() {
    return this.removal && this.removable
  }

  /** the row is not the plain list: placeholders stand in it, or the dragged icon is settling back */
  get arranging() {
    return this.kind === "reorder" || this.kind === "drop" || this.gaps.length > 0 || this.hidden !== ""
  }

  /** animations that need frames (the pointer itself does not) */
  busy(now: number) {
    return this.settle !== null || this.gaps.some((g) => !done(g.ramp, now))
  }

  hides(key: string) {
    return this.hidden === key
  }

  beginReorder(o: { item: Item; rect: Rect; press: Pt; at: Pt; position: Position; size: number; centres: number[]; from: number; now: number; W: number; H: number; removable: boolean }) {
    this.abort()
    this.kind = "reorder"
    this.key = o.item.key
    this.item = o.item
    this.position = o.position
    this.size = o.size
    this.grab = { x: (o.press.x - (o.rect.x + o.rect.w / 2)) / o.rect.w, y: (o.press.y - (o.rect.y + o.rect.h / 2)) / o.rect.h }
    this.s0 = o.rect.w / o.size
    this.centres = o.centres
    this.index = o.from
    this.away = false
    this.removable = o.removable
    this.gaps = [{ index: o.from, ramp: still(1) }] // its own place, held open
    this.move(o.at, o.now, o.W, o.H)
  }

  /** an app from outside is over the dock; `key` is its row slot if it is already shown (it steps out of the row) */
  beginDrop(o: { key: string; at: Pt; position: Position; size: number; centres: number[]; now: number; W: number; H: number }) {
    this.abort()
    this.kind = "drop"
    this.key = o.key
    this.position = o.position
    this.size = o.size
    this.grab = { x: 0, y: 0 }
    this.centres = o.centres
    this.index = -1
    this.away = false
    this.gaps = []
    this.move(o.at, o.now, o.W, o.H)
  }

  beginResize(o: { press: Pt; position: Position; size: number; W: number; H: number }) {
    this.abort()
    this.kind = "resize"
    this.position = o.position
    this.start = this.want = o.size
    this.cross0 = toAxes(o.position, o.W, o.H, o.press.x, o.press.y).cross
  }

  /** the pointer is at `at` (surface coords; may be outside the surface) */
  move(at: Pt, now: number, W: number, H: number) {
    this.at = at
    if (this.kind === "resize") {
      // measured from the screen edge, so the surface growing at the drag's start doesn't count
      this.want = resizedSize(this.start, toAxes(this.position, W, H, at.x, at.y).cross - this.cross0)
      return
    }
    if (this.kind !== "reorder" && this.kind !== "drop") return
    const gs = this.size * LIFT
    const centre = toAxes(this.position, W, H, at.x - this.grab.x * gs, at.y - this.grab.y * gs).main
    const m = metricsFor(this.size)
    const away = toAxes(this.position, W, H, at.x, at.y).cross - (m.edge + thickness(this.size))
    const index = dropIndex(this.centres, centre)
    const gone = this.kind === "reorder" && isRemoval(away, this.size)
    if (index === this.index && gone === this.away) return
    this.index = index
    this.away = gone
    this.retarget(now)
  }

  /** placeholders: the one at the drop index grows, every other one fades; none while it is dragged off */
  private retarget(now: number) {
    const want = this.dropAt
    for (const g of this.gaps) g.ramp = retarget(g.ramp, g.index === want ? 1 : 0, now, this.ms(MOTION.base), EASE.out)
    if (want >= 0 && !this.gaps.some((g) => g.index === want)) {
      this.gaps.push({ index: want, ramp: retarget(still(0), 1, now, this.ms(MOTION.base), EASE.out) })
    }
  }

  /** the row with the dragged icon taken out and the placeholders put in; cells[n] is null for a placeholder */
  arrange(shown: Item[], presenceOf: (key: string) => number, leaving: (key: string) => boolean, now: number) {
    const section = shown.map((i) => i.kind === "app" && !i.recent && !leaving(i.key))
    const skip = this.kind === "reorder" || this.kind === "drop" ? shown.findIndex((i) => i.key === this.key) : -1
    const slots: Slot[] = []
    const cells: (Item | null)[] = []
    for (const p of placeGaps(section, skip, this.gaps.map((g) => g.index))) {
      if ("gap" in p) {
        slots.push({ key: `gap:${p.gap}`, presence: valueAt(this.gaps[p.gap].ramp, now, EASE.out) })
        cells.push(null)
      } else {
        const i = shown[p.item]
        slots.push({ key: i.key, sep: i.kind === "separator", presence: presenceOf(i.key) })
        cells.push(i)
      }
    }
    return { slots, cells }
  }

  /** the lifted icon (or the one settling into its slot), or null; `strength` is the magnification still ramping out */
  ghost(now: number, strength: number, W: number, H: number): Ghost | null {
    if (this.kind === "reorder") {
      const scale = LIFT + (this.s0 - LIFT) * strength
      return (this.last = { rect: this.place(scale, W, H), scale, opacity: 1 })
    }
    const s = this.settle
    if (!s) return null
    const t = s.dur > 0 ? Math.min(1, Math.max(0, (now - s.t0) / s.dur)) : 1
    if (!s.to) return { rect: s.from, scale: s.fromScale, opacity: 1 - EASE.in(t) }
    const e = EASE.out(t)
    const r = s.to
    return {
      rect: { x: lerp(s.from.x, r.x, e), y: lerp(s.from.y, r.y, e), w: lerp(s.from.w, r.w, e), h: lerp(s.from.h, r.h, e) },
      scale: lerp(s.fromScale, 1, e),
      opacity: 1,
    }
  }

  /** the ghost kept inside the surface, with room left for the label */
  private place(scale: number, W: number, H: number): Rect {
    const gs = this.size * scale
    const room = this.position === "bottom" ? LABEL_SPACE : SIDE_ROOM
    const x = this.at.x - this.grab.x * gs - gs / 2
    const y = this.at.y - this.grab.y * gs - gs / 2
    return {
      x: clamp(x, this.position === "right" ? room : 0, W - gs - (this.position === "left" ? room : 0)),
      y: clamp(y, this.position === "bottom" ? room : 0, H - gs),
      w: gs,
      h: gs,
    }
  }

  /**
   * Let go of a reorder: the placeholders fade out and the icon's own slot stays hidden while the
   * ghost settles. Returns what was dropped.
   */
  release(now: number, W: number, H: number) {
    const out = { key: this.key, index: this.index, removal: this.removal }
    this.last ??= { rect: this.place(LIFT, W, H), scale: LIFT, opacity: 1 }
    this.kind = null
    this.hidden = this.key
    for (const g of this.gaps) g.ramp = retarget(g.ramp, 0, now, this.ms(MOTION.base), EASE.out)
    return out
  }

  /** the pointer left or the drop is done: the placeholder fades out and the row is the plain list again; returns the key that had stepped out */
  endDrop(now: number) {
    const key = this.key
    this.kind = null
    this.key = ""
    for (const g of this.gaps) g.ramp = retarget(g.ramp, 0, now, this.ms(MOTION.base), EASE.out)
    return key
  }

  /** after `release`: glide the ghost into `to`, or (null) fade it where it was dropped */
  settleInto(now: number, to: Rect | null) {
    const from = this.last
    if (!from) return
    this.settle = { t0: now, dur: this.ms(to ? MOTION.enter : MOTION.exit), from: from.rect, fromScale: from.scale, to }
  }

  /** forget what finished */
  step(now: number) {
    this.gaps = this.gaps.filter((g) => !(g.ramp.to === 0 && done(g.ramp, now)))
    if (this.settle && now >= this.settle.t0 + this.settle.dur) this.clear()
  }

  private clear() {
    this.settle = null
    this.hidden = ""
    this.item = null
    this.last = null
    if (this.kind === null) this.gaps = []
  }

  /** drop everything without a trace */
  abort() {
    this.kind = null
    this.key = ""
    this.gaps = []
    this.clear()
  }
}
