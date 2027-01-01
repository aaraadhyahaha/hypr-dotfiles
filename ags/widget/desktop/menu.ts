import { Gdk, Gtk } from "ags/gtk4"
import Graphene from "gi://Graphene"
import { contextMenu } from "../common/contextMenu"

// The desktop's two popovers, one of each for every widget: the right-click menu and the
// "Edit Widget…" form. Both hang from the desktop's Gtk.Fixed and are refilled on every open.

// the desktop holds the keyboard while one of them is up (Desktop.tsx)
const pops: Gtk.Popover[] = []
const watchers: (() => void)[] = []
export const menuUp = () => pops.some((p) => p.visible)
export const onMenuUp = (f: () => void) => void watchers.push(f)

function track(pop: Gtk.Popover) {
  pops.push(pop)
  pop.connect("notify::visible", () => watchers.forEach((f) => f()))
}

export type DeskMenu = {
  // at a point of the desktop, in its own coordinates
  open(x: number, y: number, children: Gtk.Widget[]): void
  close(): void
  // a picked row blinks, the menu closes, then `act` runs
  choose(act: () => void): void
}

export function createDeskMenu(fixed: Gtk.Fixed): DeskMenu {
  const { pop, fill, choose } = contextMenu({})
  pop.halign = Gtk.Align.START // its corner at the pointer, not its middle
  pop.set_parent(fixed)
  track(pop)
  return {
    open(x, y, children) {
      fill(children)
      pop.set_pointing_to(new Gdk.Rectangle({ x: Math.round(x), y: Math.round(y), width: 1, height: 1 }))
      pop.popup()
    },
    close: () => pop.popdown(),
    choose,
  }
}

let editor: { open(anchor: Gtk.Widget, children: Gtk.Widget[]): void; close(): void } | null = null

// called once by the desktop; `openEditor` / `closeEditor` are for the widgets' editors
export function createEditor(fixed: Gtk.Fixed) {
  const { pop, panel, fill } = contextMenu({ width: 280, from: "left", position: Gtk.PositionType.RIGHT })
  panel.add_css_class("dw-editor")
  panel.spacing = 10
  pop.set_parent(fixed)
  track(pop)
  editor = {
    open(anchor, children) {
      const [ok, p] = anchor.compute_point(fixed, new Graphene.Point({ x: 0, y: 0 }))
      if (!ok) return
      fill(children)
      pop.set_pointing_to(
        new Gdk.Rectangle({ x: Math.round(p.x), y: Math.round(p.y), width: anchor.get_width(), height: anchor.get_height() }),
      )
      pop.popup()
    },
    close: () => pop.popdown(),
  }
}

export const openEditor = (anchor: Gtk.Widget, children: Gtk.Widget[]) => editor?.open(anchor, children)
export const closeEditor = () => editor?.close()
