// What covers the dock's monitor: windows of the visible workspaces (a shown special one included).
import type { Rect } from "./types.ts"

export type Box = Rect & { workspaceId: number; fullscreen: boolean }
export type MonitorBox = { name: string; workspaceId: number; specialId: number }
export type Coverage = { fullscreen: boolean; rects: Rect[] }

/** per monitor name: the rects of the windows on its visible workspaces, and whether one is fullscreen */
export function coverageOf(boxes: Box[], monitors: MonitorBox[]): Record<string, Coverage> {
  const out: Record<string, Coverage> = {}
  for (const m of monitors) {
    const shown = boxes.filter((b) => b.workspaceId === m.workspaceId || (m.specialId !== 0 && b.workspaceId === m.specialId))
    out[m.name] = {
      fullscreen: shown.some((b) => b.fullscreen),
      rects: shown.map((b) => ({ x: b.x, y: b.y, w: b.w, h: b.h })),
    }
  }
  return out
}

export const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h

export const overlapped = (rects: Rect[], body: Rect) => rects.some((r) => intersects(r, body))
