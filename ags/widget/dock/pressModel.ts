import type { Rect } from "./types.ts"

export type Press = "item" | "settings" | "none"

export const inside = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h

/**
 * What a button press on the strip is for. While hovering, the input region reaches past both ends of
 * the body (the magnified envelope), so a press there lands on nothing: it is not claimed, and only a
 * right-click inside the body, between icons, opens the dock's settings.
 */
export function pressKind(onItem: boolean, button: number, body: Rect | null, x: number, y: number): Press {
  if (onItem) return "item"
  if (button === 3 && body && inside(body, x, y)) return "settings"
  return "none"
}
