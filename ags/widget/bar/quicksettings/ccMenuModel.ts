import type { Row } from "../menu/types"

// How the Control Center reads the bar's own menus (Sound, Wi-Fi, Bluetooth). Pure.

/** the row's reading: "Off", or what is in use, or `none` */
export function readingOf(rows: Row[], none: string): string {
  for (const r of rows) if (r.kind === "head" && r.toggle && !r.toggle.on.peek()) return "Off"
  for (const r of rows) if (r.kind === "item" && r.on) return r.text
  return none
}

/**
 * The menu as a submenu, which can't have one of its own: such a row becomes "…" and does `more`, and
 * stands right above the settings row. `bare`: without the head and what is above the first hairline.
 */
export function besideRows(rows: Row[], more: () => void, bare = false): Row[] {
  const from = bare ? rows.findIndex((r) => r.kind === "sep") + 1 : 0
  const out: Row[] = []
  let joined = false
  for (const r of rows.slice(from)) {
    if (joined && r.kind === "sep") {
      joined = false
      continue
    }
    joined = r.kind === "item" && !!r.sub
    out.push(r.kind === "item" && r.sub ? { ...r, text: `${r.text}…`, sub: undefined, act: more } : r)
  }
  return out
}
