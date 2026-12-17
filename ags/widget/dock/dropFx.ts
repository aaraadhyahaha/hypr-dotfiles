import { EASE, MOTION } from "../common/motion"
import { fallAt, SWELL, type Fall, type Target } from "./dropFxModel.ts"
import { done, retarget, still, valueAt } from "./rampModel.ts"
import type { Ramp } from "./rampModel.ts"
import type { Rect } from "./types.ts"

// What a file dragged over the dock looks like: the icon it would land on swells, a label says what
// letting go does, the Trash opens its lid, and a dropped file goes in. No GTK here: the controller
// aims it, asks it for numbers and paints them. Designed in the plan's reference/trash-drop.html.

export class DropFx<Icon> {
  private target: Target | null = null
  private said: Target | null = null // last target with a label: it fades out where it was
  private swells = new Map<string, Ramp>()
  private lid: Ramp = still(0)
  private label: Ramp = still(0)
  private fall: (Fall & { key: string; icon: Icon }) | null = null
  private ms: (d: number) => number

  constructor(ms: (d: number) => number) {
    this.ms = ms
  }

  /** what is under the drag now (null: nothing that takes it) */
  aim(t: Target | null) {
    this.target = t
    if (t) this.said = t
  }

  /** let go over `t`: the file leaves from `from`; its icon stays swollen until the file is in */
  drop(t: Target, icon: Icon, from: Rect, now: number) {
    const steps = t.lid ? [MOTION.base, MOTION.base] : [0, MOTION.exit]
    this.fall = { key: t.key, icon, from, t0: now, over: this.ms(steps[0]), into: this.ms(steps[1]), lid: t.lid }
  }

  step(now: number) {
    const f = this.fall
    if (f && now >= f.t0 + f.over + f.into) this.fall = null
    const held = this.target?.swell ? this.target.key : (this.fall?.key ?? null)
    if (held !== null && !this.swells.has(held)) this.swells.set(held, still(0))
    for (const [key, r] of this.swells) {
      const next = retarget(r, key === held ? 1 : 0, now, this.ms(MOTION.base), EASE.out)
      if (next.to === 0 && done(next, now)) this.swells.delete(key)
      else this.swells.set(key, next)
    }
    const open = this.target ? this.target.lid : !!this.fall?.lid
    this.lid = retarget(this.lid, open ? 1 : 0, now, this.ms(MOTION.exit), EASE.out)
    this.label = retarget(this.label, this.target ? 1 : 0, now, this.ms(MOTION.fast), EASE.standard)
  }

  /** the least `key`'s icon is scaled to, 1 when it is not a target */
  grow(key: string, now: number) {
    const r = this.swells.get(key)
    return r ? 1 + (SWELL - 1) * valueAt(r, now, EASE.out) : 1
  }

  /** 0 (shut) .. 1 (open) */
  lidAt(now: number) {
    return valueAt(this.lid, now, EASE.out)
  }

  labelAt(now: number): { target: Target; opacity: number } | null {
    const opacity = valueAt(this.label, now, EASE.standard)
    return this.said && opacity > 0 ? { target: this.said, opacity } : null
  }

  get falling() {
    return this.fall
  }

  /** the falling file, on its way into an icon that is `into` when swollen */
  fallen(into: Rect, now: number) {
    return this.fall && fallAt(this.fall, into, now, EASE.out, EASE.in)
  }

  /** some icon is larger than it rests */
  get swollen() {
    return this.swells.size > 0
  }

  /** still moving */
  busy(now: number) {
    if (this.fall || !done(this.lid, now) || !done(this.label, now)) return true
    for (const r of this.swells.values()) if (!done(r, now)) return true
    return false
  }

  /** the drag is gone but what it left on screen is not finished: the dock has to stay */
  finishing(now: number) {
    return !!this.fall || (this.lid.to === 0 && !done(this.lid, now))
  }

  abort() {
    this.target = this.said = this.fall = null
    this.swells.clear()
    this.lid = this.label = still(0)
  }
}
