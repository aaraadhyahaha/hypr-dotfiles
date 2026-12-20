// When is the dock on screen? Pure reducer: the caller owns the one timer.
import { TIMING } from "./configModel.ts"
import type { Mode } from "./types.ts"

export type HideCtx = {
  mode: Mode
  overlapped: boolean // a window covers the resting body (dodge)
  fullscreen: boolean
  blocked: boolean // desktop edit mode (the gallery needs the bottom edge) or the Desk
  focus: boolean // focus mode: windows take the whole screen, so even "always" goes
  inEdge: boolean // pointer (or a drag) rests on the screen edge
  inDock: boolean
  held: boolean // menu or popover open, dragging, keyboard mode, explicit show
}
export type HideState = { visible: boolean; pending: "show" | "hide" | null }
/** timer: start one of that many ms, keep the running one, or cancel it */
export type Step = { state: HideState; timer: number | "keep" | "cancel" }

export function wants(s: HideState, c: HideCtx): boolean {
  if (c.focus) return false
  // "always" holds an exclusive zone; unmapping it would re-tile every window
  if (c.mode === "always") return true
  if (c.blocked) return false
  if (c.held || (c.inDock && s.visible)) return true
  if (c.fullscreen) return false
  if (c.inEdge) return true
  return c.mode === "dodge" && !c.overlapped
}

export function step(s: HideState, c: HideCtx, t = TIMING): Step {
  const want = wants(s, c)
  if (want === s.visible) return { state: { visible: s.visible, pending: null }, timer: "cancel" }
  const dir = want ? "show" : "hide"
  // only the edge dwell and leaving are debounced; an empty workspace shows at once
  const byEdge = want && !wants(s, { ...c, inEdge: false })
  const delay = want ? (byEdge ? t.reveal : 0) : c.focus || c.blocked || c.fullscreen ? 0 : t.hide
  if (delay === 0) return { state: { visible: want, pending: null }, timer: "cancel" }
  if (s.pending === dir) return { state: s, timer: "keep" }
  return { state: { visible: s.visible, pending: dir }, timer: delay }
}

/** the timer ran out */
export const fire = (s: HideState): HideState =>
  s.pending ? { visible: s.pending === "show", pending: null } : s
