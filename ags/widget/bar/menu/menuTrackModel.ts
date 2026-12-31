import type { Row } from "./types"
import { clamp } from "../../../service/values.ts"

// What the pointer and the keys mean on the menu bar (bar.menu), without GTK. The rules are the approved
// prototype's (~/Projects/menubar-prototype/app.js): its hit(), aiming(), track(), step().
// Coordinates are logical px from the monitor's top left, which the bar and the menu host share.

export type Rect = { x: number; y: number; w: number; h: number }
export type Point = { x: number; y: number }
export type Size = { w: number; h: number }

export const within = (r: Rect, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h

// ── hit test
/** depth 0 is the open menu, 1 its submenu. `row` counts items only: a hairline or a label is just "menu" */
export type Hit =
  | { at: "title"; id: string }
  | { at: "bar" }
  | { at: "row"; depth: number; row: number }
  | { at: "menu"; depth: number }
  | { at: "out" }

export type Level = { box: Rect; view: Rect; rows: Rect[] } // `view`: the part of the box rows show in, when it scrolls

export function hitTest(x: number, y: number, bar: { height: number; titles: { id: string; x: number; w: number }[] }, levels: Level[]): Hit {
  if (y >= 0 && y < bar.height) {
    const t = bar.titles.find((t) => x >= t.x && x < t.x + t.w)
    return t ? { at: "title", id: t.id } : { at: "bar" }
  }
  for (let depth = levels.length - 1; depth >= 0; depth--) {
    const l = levels[depth]
    if (!within(l.box, x, y)) continue
    const row = within(l.view, x, y) ? l.rows.findIndex((r) => within(r, x, y)) : -1
    return row < 0 ? { at: "menu", depth } : { at: "row", depth, row }
  }
  return { at: "out" }
}

// ── the pointer
const SLACK = 8 // the triangle reaches this far past the submenu's corners

/** heading for the open submenu: inside the triangle from the last point to its near edge */
export function aiming(from: Point | null, x: number, y: number, sub: Rect | null): boolean {
  if (!from || !sub) return false
  const near = sub.x > from.x ? sub.x : sub.x + sub.w
  const f = (x - from.x) / (near - from.x)
  return f > 0 && f <= 1.02 && y >= from.y + (sub.y - SLACK - from.y) * f && y <= from.y + (sub.y + sub.h + SLACK - from.y) * f
}

export type Pick = { text: string; off: boolean; sub: boolean } // a row as the rules see it

export type Move =
  | { do: "title"; id: string }
  | { do: "row"; row: number; opens: boolean } // in the menu; -1: none. `opens`: its submenu shows at once
  | { do: "subrow"; row: number }
  | { do: "wait" } // on its way to the submenu: ask again when it stalls
  | { do: "none" }

/** the pointer moved to x, y with a menu open. `sub` is the open submenu's box */
export function moveDoes(hit: Hit, x: number, y: number, s: { sel: number; sub: Rect | null; aim: Point | null; picks: Pick[][] }): Move {
  if (hit.at === "title") return { do: "title", id: hit.id }
  if (hit.at === "row" || hit.at === "menu") {
    const at = hit.at === "row" ? hit.row : -1
    const pick = s.picks[hit.depth]?.[at]
    const row = pick && !pick.off ? at : -1
    if (hit.depth > 0) return { do: "subrow", row }
    if (s.sub && at !== s.sel && aiming(s.aim, x, y, s.sub)) return { do: "wait" }
    return { do: "row", row, opens: row >= 0 && pick!.sub }
  }
  return s.sub ? { do: "none" } : { do: "row", row: -1, opens: false }
}

/** a button went down. `opens`: the title under it has a menu or a panel. A row acts on release */
export function pressDoes(hit: Hit, openId: string | null, opens: boolean): "open" | "close" | "press" | "none" {
  if (hit.at === "title") return !opens ? "press" : hit.id === openId ? "close" : "open"
  return openId !== null && (hit.at === "bar" || hit.at === "out") ? "close" : "none"
}

/** the button that went down came up, with a menu open */
export function releaseDoes(hit: Hit, picks: Pick[][]): "pick" | "close" | "stay" {
  if (hit.at === "row") {
    const p = picks[hit.depth]?.[hit.row]
    return p && !p.off && !p.sub ? "pick" : "stay"
  }
  return hit.at === "bar" || hit.at === "out" ? "close" : "stay"
}

// ── the keys
/** the next row that can be selected, round the ends. From nothing: down is the first, up the last. -1: there is none */
export function nextRow(picks: { off: boolean }[], from: number, dir: 1 | -1): number {
  const n = picks.length
  let k = from < 0 && dir < 0 ? n : from
  for (let i = 0; i < n; i++) {
    k = (k + dir + n) % n
    if (!picks[k].off) return k
  }
  return -1
}

export const typedRow = (picks: { text: string; off: boolean }[], typed: string) =>
  picks.findIndex((p) => !p.off && p.text.toLowerCase().startsWith(typed.toLowerCase()))

/** the title beside `id`, skipping those that can't open. Itself when it is the only one */
export function nextTitle(titles: { id: string; can: boolean }[], id: string, dir: 1 | -1): string {
  const n = titles.length, at = titles.findIndex((t) => t.id === id)
  if (at < 0) return id
  for (let i = 1; i <= n; i++) {
    const t = titles[(at + dir * i + n * i) % n]
    if (t.can) return t.id
  }
  return id
}

// ── places
export type Screen = Size & { top: number; edge: number; scale: number } // `top`: the bar's height
/** onto whole device pixels, so a menu's edge is as sharp at 1.25 as at 1 */
const snap = (v: number, scale: number) => Math.round(v * scale) / scale
const fit = (s: Size, scr: Screen): Size => ({ w: Math.min(s.w, scr.w - 2 * scr.edge), h: Math.min(s.h, scr.h - scr.top - scr.edge) })

/** under its title, sharing one edge with it, kept on screen */
export function placeMenu(title: { x: number; w: number }, align: "left" | "right", size: Size, scr: Screen): Rect {
  const { w, h } = fit(size, scr)
  const x = align === "right" ? title.x + title.w - w : title.x
  return { x: snap(clamp(x, scr.edge, scr.w - w - scr.edge), scr.scale), y: snap(scr.top, scr.scale), w, h }
}

/** beside the menu, its first row level with the row that opened it; on the left when the right has no room */
export function placeSub(menu: Rect, rowTop: number, size: Size, scr: Screen, inset: number, overlap: number): Rect {
  const { w, h } = fit(size, scr)
  const right = menu.x + menu.w - overlap
  const x = right + w > scr.w - scr.edge ? menu.x - w + overlap : right
  const y = clamp(rowTop - inset, scr.top, scr.h - scr.edge - h)
  return { x: snap(Math.max(scr.edge, x), scr.scale), y: snap(y, scr.scale), w, h }
}

/** how far a menu is scrolled once the row at `top` shows whole. The first and last show what is beyond them too */
export function scrollTo(row: { top: number; h: number; first: boolean; last: boolean }, scroll: number, view: number, content: number): number {
  const max = Math.max(0, content - view)
  if (row.first) return 0
  if (row.last) return max
  return Math.max(0, Math.min(max, Math.max(row.top + row.h - view, Math.min(scroll, row.top))))
}

// ── reading rows again
const said = (v: unknown) => (typeof v === "string" ? v : v === undefined ? null : true) // a live text redraws itself

function drawn(r: Row): unknown[] {
  switch (r.kind) {
    case "sep": return ["sep"]
    case "label": return ["label", r.text]
    case "head": return ["head", r.text, said(r.note), !!r.toggle]
    case "note": return ["note", said(r.text)]
    case "slider": return ["slider", r.icons ?? null, said(r.lead), r.name ?? null, r.id ?? null]
    case "player": return ["player", r.title, r.artist, r.cover]
    case "item": return ["item", r.id ?? null, r.text, r.icon ?? null, r.key ?? null, r.end ?? null, !!r.lock, r.on ?? null, !!r.off, !!r.sub, !!r.toggle]
  }
}
/** would these draw the same? What a row does (`act`, `sub`) may differ */
export const sameRows = (a: Row[], b: Row[]) => a.length === b.length && JSON.stringify(a.map(drawn)) === JSON.stringify(b.map(drawn))

/** one name per row to find it by later: a second "Untitled" is its own row */
export function rowIds(items: { id?: string; text: string }[]): string[] {
  const seen = new Map<string, number>()
  return items.map((i) => {
    const id = i.id ?? i.text, n = seen.get(id) ?? 0
    seen.set(id, n + 1)
    return n ? `${id}\n${n}` : id
  })
}
