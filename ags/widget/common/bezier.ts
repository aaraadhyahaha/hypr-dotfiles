export type Ease = (t: number) => number

// CSS cubic-bezier(x1, y1, x2, y2) as a function of linear progress; y isn't clamped, so y1 > 1 overshoots
export function bezier(x1: number, y1: number, x2: number, y2: number): Ease {
  const cx = 3 * x1, bx = 3 * (x2 - x1) - cx, ax = 1 - cx - bx
  const cy = 3 * y1, by = 3 * (y2 - y1) - cy, ay = 1 - cy - by
  const x = (t: number) => ((ax * t + bx) * t + cx) * t
  const dx = (t: number) => (3 * ax * t + 2 * bx) * t + cx
  const y = (t: number) => ((ay * t + by) * t + cy) * t
  return (p) => {
    if (p <= 0) return 0
    if (p >= 1) return 1
    let t = p
    for (let i = 0; i < 6; i++) {
      const d = dx(t)
      if (Math.abs(d) < 1e-6) break
      t -= (x(t) - p) / d
    }
    // Newton can wander on flat curves; bisection always lands
    if (t < 0 || t > 1 || Math.abs(x(t) - p) > 1e-4) {
      let lo = 0, hi = 1
      t = p
      for (let i = 0; i < 24; i++) {
        x(t) < p ? (lo = t) : (hi = t)
        t = (lo + hi) / 2
      }
    }
    return y(t)
  }
}
