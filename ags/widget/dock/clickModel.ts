import type { AppGroup, Win } from "./types.ts"

export type Click = { button: "left" | "middle" | "right"; shift: boolean; ctrl: boolean }
export type Action =
  | { type: "launch" } // start it, or ask it for another window
  | { type: "focus"; address: string }
  | { type: "restore"; address: string }
  | { type: "minimize"; address: string }
  | { type: "menu" }
  | { type: "none" }

/** the next window after `from` in an order that doesn't change as focus moves */
export function cycle(windows: Win[], from: string, dir: 1 | -1): string {
  const order = [...windows].sort((a, b) => a.workspaceId - b.workspaceId || a.address.localeCompare(b.address))
  const i = order.findIndex((w) => w.address === from)
  return order[(i + dir + order.length) % order.length].address
}

export function decide(
  app: AppGroup,
  click: Click,
  focused: string | null,
  clickFocused: "cycle" | "minimize" | "none",
): Action {
  if (click.button === "right" || (click.button === "left" && click.ctrl)) return { type: "menu" }
  if (click.button === "middle" || click.shift) return { type: "launch" }
  if (app.windows.length === 0) return { type: "launch" }
  const shown = app.windows.filter((w) => !w.minimized)
  if (shown.length === 0) return { type: "restore", address: app.windows[0].address }
  const current = shown.find((w) => w.address === focused)
  if (!current) return { type: "focus", address: shown[0].address }
  if (clickFocused === "minimize") return { type: "minimize", address: current.address }
  if (clickFocused === "cycle" && shown.length > 1) return { type: "focus", address: cycle(shown, current.address, 1) }
  return { type: "none" }
}

/**
 * Scroll deltas to window-cycling steps. A wheel reports one unit per notch; a touchpad reports
 * surface px, 120 of which are one step. `acc` carries the remainder between events.
 */
export function scrollSteps(acc: number, dy: number, unit: "wheel" | "surface"): { steps: number; acc: number } {
  const per = unit === "wheel" ? 1 : 120
  const total = acc + dy
  const steps = Math.trunc(total / per)
  return { steps, acc: total - steps * per }
}
