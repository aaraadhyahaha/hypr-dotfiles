import type { Column } from "../quicksettings/ccModel"

/** The column a panel covers whose right edge is its title's (`right`), kept `edge` px from the screen's sides. */
export function columnUnder(right: number, screen: number, edge: number, w: number, h: number): Column {
  const x = Math.max(edge, Math.min(right - w, screen - w - edge))
  return { right: screen - x - w, w, h }
}
