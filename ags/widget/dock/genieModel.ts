// What the minimize effects need to know about a window (Effect.ts). The pour itself is drawn and
// computed by native/dockfx.
import type { Rect } from "./types.ts"

const clamp01 = (v: number) => Math.min(1, Math.max(0, v))

/**
 * The device px a window covers on its monitor, the way Hyprland rounds it: each edge on its own.
 * `at`, `size` and the monitor's origin are global logical px.
 */
export function devicePx(at: [number, number], size: [number, number], origin: { x: number; y: number }, scale: number): Rect {
  const x = Math.round((at[0] - origin.x) * scale)
  const y = Math.round((at[1] - origin.y) * scale)
  return {
    x,
    y,
    w: Math.round((at[0] - origin.x + size[0]) * scale) - x,
    h: Math.round((at[1] - origin.y + size[1]) * scale) - y,
  }
}

export type Seen = { address: string; at: [number, number]; size: [number, number]; floating: boolean; focus: number }

const meets = (a: Seen, b: Seen) =>
  a.at[0] < b.at[0] + b.size[0] && b.at[0] < a.at[0] + a.size[0] && a.at[1] < b.at[1] + b.size[1] && b.at[1] < a.at[1] + a.size[1]

/**
 * Does another window lie over `win`? The overlay would draw `win` on top of it. Floating windows lie
 * over tiled ones; among floating ones the focused window (`focus` 0) is on top.
 */
export const covered = (win: Seen, shown: Seen[]) =>
  shown.some((w) => w.address !== win.address && w.floating && (!win.floating || win.focus !== 0) && meets(w, win))

/** what Hyprland multiplies a window by: a rule's override replaces the configured opacity */
export const opacityOf = (value: number, override: boolean, configured: number) => clamp01(override ? value : value * configured)
