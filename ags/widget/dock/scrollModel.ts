import { scrollSteps } from "./clickModel.ts"

/** the touchpad remainder carried between scroll events, when it was last added to, and on which app */
export type ScrollState = { acc: number; at: number; key: string }
export const FRESH_SCROLL: ScrollState = { acc: 0, at: 0, key: "" }

/**
 * `scrollSteps` plus the rule that a remainder belongs to one burst on one icon: after `idle` ms
 * without scrolling, or on a different icon, the next event starts from zero, so a half-finished
 * swipe doesn't tip the next one over early. (Leaving the dock resets to `FRESH_SCROLL`.)
 */
export function scrollBurst(
  s: ScrollState,
  key: string,
  dy: number,
  unit: "wheel" | "surface",
  now: number,
  idle: number,
): { steps: number; state: ScrollState } {
  const stale = key !== s.key || now - s.at > idle
  const r = scrollSteps(stale ? 0 : s.acc, dy, unit)
  return { steps: r.steps, state: { acc: r.acc, at: now, key } }
}
