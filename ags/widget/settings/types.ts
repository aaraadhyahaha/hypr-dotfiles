import type { Accessor } from "ags"
import type { Gtk } from "ags/gtk4"
import type { PageOf } from "./settingsModel"

// A row reads through `value` and writes through `set`; changes apply at once. rows.ts draws them.

type Base = {
  label: string // also what search matches; over a list it is the heading
  hint?: string
  needs?: Accessor<boolean> // dimmed and off while false
  visible?: Accessor<boolean> // gone while false (missing hardware or tool)
}

export type ListItem = {
  id: string // keeps the row in place when the list changes
  label: string
  sub?: string
  icon?: string // a Material Symbols name, like every icon here
  end?: string // short text before the check mark
  on: boolean // shows the check mark
  onClick: () => void
  ask?: { placeholder: string; submit: (text: string) => void } // a click asks for a password first; shows the lock
}

export type Row = Base &
  (
    | { kind: "switch"; value: Accessor<boolean>; set: (on: boolean) => void }
    | { kind: "segment"; value: Accessor<string>; set: (v: string) => void; choices: { value: string; text: string }[] }
    | {
        kind: "slider"
        value: Accessor<number>
        set: (v: number) => void
        live?: boolean // calls `set` while dragging (volume, brightness), not only on release
        min: number
        max: number
        step: number
        snap: (raw: number) => number
        text: (v: number) => string
      }
    | { kind: "stepper"; value: Accessor<number>; set: (v: number) => void; min: number; max: number; step: number; text: (v: number) => string }
    | { kind: "info"; value: Accessor<string> } // only to read
    | { kind: "go"; value?: Accessor<string>; onClick: () => void } // opens something else
    | { kind: "list"; items: Accessor<ListItem[]>; empty: Accessor<string> } // `empty`: the line shown with no items
  )

export type Page = PageOf<Row> & {
  head?: () => Gtk.Widget // drawn between the title and the rows
  refresh?: () => void // re-read state that has no change events; runs just after the window opens
  onShow?: () => void // the page itself came on screen / left it (scans)
  onHide?: () => void
}
