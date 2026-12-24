// Pure: where the lock screen's clock is on its way to the bar, and what to say after a password.
import { LOCK } from "../common/motionTokens.ts"

export type Size = { w: number; h: number } // of the time's digits
export type Pose = Size & { x: number; y: number; serif: number; plain: number } // x, y: the centre; alphas

const BAR = { right: 14, middle: 14 } // the bar's clock: its right edge from the screen's, its digits' middle
const REST = 276 / 864 // the lock screen's clock: its digits' middle, as a part of the screen's height
const BOW = 26 / 864 // the flight's arc
const SWAP_LENGTH = 0.2

const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** The clock at `t`: 0 on the lock screen, 1 in the bar. `serif` and `plain` are its size in each face. */
export function clockPose(t: number, screen: Size, serif: Size, plain: Size): Pose {
  const k = Math.min(1, Math.max(0, (t - LOCK.swap) / Math.min(SWAP_LENGTH, 1 - LOCK.swap)))
  return {
    x: mix(screen.w / 2, screen.w - BAR.right - plain.w / 2, t),
    y: mix(screen.h * REST, BAR.middle, t) + Math.sin(Math.PI * t) * screen.h * BOW,
    w: mix(serif.w, plain.w, t),
    h: mix(serif.h, plain.h, t),
    // square roots: the two together never look thinner than one
    serif: Math.sqrt(1 - k),
    plain: Math.sqrt(k),
  }
}

// Tacet's mark on its 100-unit box (as in ~/Projects/tacet-font); the desktop opens from the block
export const MARK = { size: 132 / 864, block: [25, 31.25, 75, 56.25], bars: [[6.25, 18.75, 93.75, 31.25], [6.25, 68.75, 93.75, 81.25]] }
export type Box = { x: number; y: number; w: number; h: number }

/** A part of the mark, centred on the screen. */
export function markBox([l, t, r, b]: number[], screen: Size): Box {
  const k = (screen.h * MARK.size) / 100
  return { x: screen.w / 2 + (l - 50) * k, y: screen.h / 2 + (t - 50) * k, w: (r - l) * k, h: (b - t) * k }
}

/** The opening at `t`: 0 the mark's block, 1 the whole screen. */
export function openingBox(t: number, screen: Size): Box {
  const b = markBox(MARK.block, screen)
  return { x: mix(b.x, 0, t), y: mix(b.y, 0, t), w: mix(b.w, screen.w, t), h: mix(b.h, screen.h, t) }
}

export type Verdict = { kind: "open" } | { kind: "wrong"; text: string } | { kind: "broken" }

/** What the password helper's exit status and output (PAM's own lines) mean. */
export function verdict(status: number, output: string): Verdict {
  if (status === 0) return { kind: "open" }
  if (status !== 1) return { kind: "broken" } // it couldn't ask PAM: no password would ever work here
  const said = output.split("\n").map((l) => l.trim()).filter(Boolean).join(" ")
  // after three wrong ones PAM refuses even the right one for a while, and says so
  return { kind: "wrong", text: /locked/i.test(said) ? said : "Wrong password. Try again." }
}
