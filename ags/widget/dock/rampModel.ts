// Time-based values for the dock's one frame callback: ramps that can be retargeted
// mid-flight, and the launch hop. Easing functions come from the caller (EASE in motion.ts).

export type Ease = (p: number) => number
export type Ramp = { from: number; to: number; t0: number; duration: number }

export const still = (v: number): Ramp => ({ from: v, to: v, t0: 0, duration: 0 })

export const done = (r: Ramp, now: number) => r.duration <= 0 || now >= r.t0 + r.duration

export function valueAt(r: Ramp, now: number, ease: Ease): number {
  if (done(r, now)) return r.to
  return r.from + (r.to - r.from) * ease(Math.max(0, (now - r.t0) / r.duration))
}

/** head somewhere else from wherever it is now; the same target leaves it running */
export function retarget(r: Ramp, to: number, now: number, duration: number, ease: Ease): Ramp {
  if (r.to === to) return r
  return { from: valueAt(r, now, ease), to, t0: now, duration }
}

/** stopAfter: hops to complete before resting; null keeps hopping */
export type Bounce = { t0: number; period: number; stopAfter: number | null }

export const bounce = (now: number, period: number, hops: number | null = null): Bounce => ({
  t0: now,
  period,
  stopAfter: hops,
})

/** 0 (resting) .. 1 (top of the hop): a parabola, so it rises and falls like a thrown thing */
export function bounceHeight(b: Bounce, now: number): number {
  const cycle = Math.max(0, (now - b.t0) / b.period)
  if (bounceDone(b, now)) return 0
  const t = cycle % 1
  return 4 * t * (1 - t)
}

export const bounceDone = (b: Bounce, now: number) => b.stopAfter !== null && (now - b.t0) / b.period >= b.stopAfter

/** finish the hop in progress, then rest */
export function bounceStop(b: Bounce, now: number): Bounce {
  const hops = Math.max(1, Math.ceil((now - b.t0) / b.period))
  return { ...b, stopAfter: b.stopAfter === null ? hops : Math.min(b.stopAfter, hops) }
}
