import type { Accessor } from "ags"
import type { Gdk, Gtk } from "ags/gtk4"

// The contract between the bar strip, the menu engine and everything that has a menu (docs/menubar/CONTRACT.md).

/** "C S T": modifiers C ctrl, S shift, A alt, W super, then the key as shown ("T", "←", "F11", "Space"). */
export type Shortcut = string

type Live<T> = T | Accessor<T>

export type Item = {
  kind: "item"
  text: string
  /** finds the row again when an open menu's rows are read again; default: `text` */
  id?: string
  icon?: string // a Material Symbols name
  key?: Shortcut
  end?: string // plain dim text where a shortcut would be ("80%")
  lock?: boolean // a lock glyph at the end
  /** a check: in the icon column, or at the end when the row has an icon. undefined: not checkable */
  on?: boolean
  off?: boolean // dimmed, can't be selected or picked; never hide a row instead
  /** a submenu, one level deep. Read as it opens and on every refresh */
  sub?: () => Row[]
  onSub?: (open: boolean) => void // it opened or closed
  /** runs after the menu has closed */
  act?: () => void
}

export type Row =
  | { kind: "sep" } // a hairline
  | { kind: "label"; text: string } // small heading over a group
  | { kind: "head"; text: string; note?: Live<string>; toggle?: { on: Accessor<boolean>; set: (on: boolean) => void } }
  | { kind: "note"; text: Live<string> } // one or more lines of dim text
  | { kind: "slider"; value: Accessor<number>; set: (v: number) => void; icons: [string, string] } // 0..1
  | Item

export type Menu = {
  kind: "menu"
  /** read as the menu opens and again on every `watch` call. [] = nothing yet: the menu shows with its first rows */
  rows: () => Row[]
  /** while open: call `changed` when `rows()` would differ. Returns how to stop */
  watch?: (changed: () => void) => () => void
  onOpen?: () => void
  onClose?: () => void
}

/** A widget shown under its title instead of rows (Control Center, notification center). It handles its own pointer and keys. */
export type Panel = {
  kind: "panel"
  build: (host: MenuHost) => Gtk.Widget // called once per bar, on first use or `warm`
  warm?: boolean // build soon after start, so the first open doesn't pay for it
  onOpen?: () => void // before its first frame
  onClose?: () => void
  /** a key the panel wants before the engine; true = handled. Escape closes the panel otherwise */
  onKey?: (keyval: number, mods: Gdk.ModifierType) => boolean
}

export type Title = {
  /** unique on the bar and stable: an open menu stays open across `setTitles` while its id is there */
  id: string
  /** the bar item's inside, made once per bar */
  content: () => Gtk.Widget
  look?: "logo" | "app" | "status" | "last" // paddings and weight; undefined: a plain menu title
  align?: "left" | "right" // the edge a menu shares with its title; default left
  opens?: Menu | Panel
  /** a press on a title without `opens` (recording: stop) */
  press?: () => void
  visible?: Accessor<boolean>
  tooltip?: Accessor<string>
  onScroll?: (dy: number) => void
  onMiddle?: () => void
}

export type Slot = { title: Title; widget: Gtk.Widget } // `widget`: the full-height box the strip put on the bar

/** One per monitor. Made by the engine, driven by the strip. */
export type MenuHost = {
  /** tracks the pointer on the bar's window too. Once, before it is shown */
  attach: (bar: Gtk.Window) => void
  /** every title on the bar, left to right, hidden ones too */
  setTitles: (slots: Slot[]) => void
  open: (id: string, how?: "pointer" | "keys") => void // "keys" also selects the first row
  toggle: (id: string, how?: "pointer" | "keys") => void
  close: () => void
  openId: Accessor<string | null>
}
