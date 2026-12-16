import { Gdk, Gtk } from "ags/gtk4"
import Graphene from "gi://Graphene"
import { glassMenu } from "../common/glassMenu"
import { glassModeUnder } from "../bar/quicksettings/cc"

// The desktop's two popovers, one of each for every widget: the right-click menu and the
// "Edit Widget…" form. Both hang from the desktop's Gtk.Fixed and are refilled on every open.

const WIDTH = 230
const HEIGHT = 300 // roughly the tallest menu, to ask what is under it

export type DeskMenu = {
  // at a point of the desktop, in its own coordinates
  open(x: number, y: number, children: Gtk.Widget[]): void
  close(): void
  // a picked row blinks, the menu closes, then `act` runs
  choose(act: () => void): void
}

export function createDeskMenu(fixed: Gtk.Fixed): DeskMenu {
  let at = { x: 0, y: 0 }
  const { pop, fill, choose } = glassMenu({
    width: WIDTH,
    // near an edge the menu flips to the pointer's other side: ask about both
    under: () =>
      glassModeUnder({
        right: fixed.get_width() - at.x - WIDTH,
        top: at.y - HEIGHT,
        w: 2 * WIDTH,
        h: 2 * HEIGHT,
      }),
  })
  pop.halign = Gtk.Align.START // its corner at the pointer, not its middle
  pop.set_parent(fixed)
  return {
    open(x, y, children) {
      at = { x: Math.round(x), y: Math.round(y) }
      fill(children)
      pop.set_pointing_to(new Gdk.Rectangle({ ...at, width: 1, height: 1 }))
      pop.popup()
    },
    close: () => pop.popdown(),
    choose,
  }
}

let editor: { open(anchor: Gtk.Widget, children: Gtk.Widget[]): void; close(): void } | null = null

// called once by the desktop; `openEditor` / `closeEditor` are for the widgets' editors
export function createEditor(fixed: Gtk.Fixed) {
  const { pop, panel, fill } = glassMenu({ width: 280, from: "left", position: Gtk.PositionType.RIGHT })
  panel.add_css_class("dw-editor")
  panel.spacing = 10
  pop.set_parent(fixed)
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
