import type { Position, Rect } from "./types.ts"

/** where the context menu hangs (overlay px): level with `rect`, `gap` beyond everything within `extent` of the dock's edge */
export function menuPoint(
  position: Position,
  rect: Rect,
  surfaceW: number,
  surfaceH: number,
  extent: number,
  gap: number,
): { x: number; y: number } {
  const off = extent + gap
  if (position === "bottom") return { x: rect.x + rect.w / 2, y: surfaceH - off }
  return { x: position === "left" ? off : surfaceW - off, y: rect.y + rect.h / 2 }
}
