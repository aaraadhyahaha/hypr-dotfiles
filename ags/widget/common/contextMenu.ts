import { Gtk } from "ags/gtk4"
import { bloomFrame, type From } from "./bloom"
import { menuSelection } from "./menuSelection"
import { ENTER, Motion, onShow } from "./motion"

// Context menus (core.context-menu): the menu bar's card, in the right-click menus' own measure, holding Bloom kit
// rows (bloomRow, bloomSwitchRow, bloomPills, bloomHead). Styles: _contextmenu.scss.
//
// Keep one per place and refill it (`fill`) on every open. The caller parents `pop`.

// every right-click menu is as wide as the dock's
export const MENU_WIDTH = 264
export const MENU_PAD = 6 // $menu-pad

export type ContextMenu = {
  pop: Gtk.Popover
  panel: Gtk.Box
  /** `keep`: the same page drawn again, so the keyboard's place in it stays */
  fill(children: Gtk.Widget[], keep?: boolean): void
  /** what a row that closes the menu does: blink, close, then `act` */
  choose(act: () => void): void
  /** the rows scrolled under the pointer */
  follow(): void
}

export function contextMenu({ width = MENU_WIDTH, from = "top", position = Gtk.PositionType.BOTTOM, wrap = (w) => w }: {
  width?: number
  from?: From // the side it arrives from
  position?: Gtk.PositionType
  wrap?: (card: Gtk.Widget) => Gtk.Widget // something around the card (the dock's badge)
}): ContextMenu {
  const pop = new Gtk.Popover({ hasArrow: false, position })
  const panel = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, widthRequest: width })
  panel.add_css_class("bloom")
  panel.add_css_class("menu-card")

  const { refilled, choose, follow } = menuSelection(pop, panel)
  const fill = (children: Gtk.Widget[], keep = false) => {
    for (let c = panel.get_first_child(); c; c = panel.get_first_child()) panel.remove(c)
    for (const c of children) panel.append(c)
    refilled(keep)
  }

  const d = -ENTER.menu.from.y
  const offset = from === "bottom" ? { y: d } : from === "left" ? { x: -d } : from === "right" ? { x: d } : { y: -d }
  const motion = new Motion({ origin: from })
  motion.append(wrap(panel))
  pop.set_child(motion)
  bloomFrame(pop, motion)
  onShow(pop, motion, { ...ENTER.menu, from: offset })
  return { pop, panel, fill, choose, follow }
}

// a hairline between groups of rows
export function menuSep(): Gtk.Widget {
  const s = new Gtk.Box()
  s.add_css_class("pnl-sep")
  return s
}
