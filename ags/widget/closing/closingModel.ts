// Pure: the frames of the shutdown scene, and the card that names the apps it waits for.
import { type PowerOp } from "../../service/powerModel.ts"
import { bezier } from "../common/bezier.ts"
import { CLOSING, CURVES, DURATIONS, LOCK } from "../common/motionTokens.ts"

const TURN = DURATIONS.base // the bar and dock fade, and at the end the block turns white
export const LENGTH = CLOSING.close + TURN + CLOSING.rest

const closing = bezier(...LOCK.opening)
const standard = bezier(...CURVES.standard)

/**
 * The scene `ms` after its start. `cover`: the wallpaper's opacity over the desktop, which is how the bar and
 * dock go. `open`: openingBox's t. `wall`: the wallpaper's opacity over the mark's block.
 */
export const closingAt = (ms: number) => ({
  cover: standard(ms / TURN),
  open: 1 - closing(ms / CLOSING.close),
  wall: 1 - standard((ms - CLOSING.close) / TURN),
})

export type Ending = Extract<PowerOp, "logout" | "reboot" | "shutdown">
const WORDS: Record<Ending, { then: string; anyway: string; failed: string }> = {
  logout: { then: "You are logged out", anyway: "Log Out Anyway", failed: "Couldn’t log out" },
  reboot: { then: "The computer restarts", anyway: "Restart Anyway", failed: "Couldn’t restart" },
  shutdown: { then: "The computer shuts down", anyway: "Shut Down Anyway", failed: "Couldn’t shut down" },
}

export function wording(op: Ending, names: string[]) {
  const one = names.length === 1
  const { then, anyway, failed } = WORDS[op]
  return {
    title: one ? `${names[0]} is still open` : `${names.length} apps are still open`,
    message: `${one ? "It" : "They"} may have unsaved work. ${then} once ${one ? "it closes" : "they close"}.`,
    anyway,
    failed,
  }
}

export type OpenApp = { key: string; cls: string; address: string }

/** one entry per app, in the windows' order; `address` is its first window */
export function appsOf(windows: { address: string; class: string }[], keyOf: (cls: string) => string | null): OpenApp[] {
  const apps = new Map<string, OpenApp>()
  for (const w of windows) {
    const key = keyOf(w.class) ?? w.class
    if (!apps.has(key)) apps.set(key, { key, cls: w.class, address: w.address })
  }
  return [...apps.values()]
}
