import { Gdk, Gtk } from "ags/gtk4"
import { bloomRow, icon } from "../../common/bloom"
import { glassMenu, type GlassMenu } from "../../common/glassMenu"
import { glassModeUnder } from "../quicksettings/cc"

// Right-click menus of the bar's own items: one glass menu per bar, refilled and pointed at the item.
export type MenuRow = { icon: string; text: string; on?: boolean; act: () => void }

const WIDTH = 210
const ROW_H = 28 // $menu-row-h in _glassmenu.scss

type BarMenu = GlassMenu & { at: { right: number; h: number } }
const menus = new WeakMap<Gtk.Widget, BarMenu>()

function menuOf(host: Gtk.Widget): BarMenu {
  const old = menus.get(host)
  if (old) return old
  const at = { right: 0, h: 0 }
  const menu = Object.assign(glassMenu({ width: WIDTH, under: () => glassModeUnder({ right: at.right, w: WIDTH, h: at.h }) }), { at })
  menu.pop.set_parent(host)
  menus.set(host, menu)
  return menu
}

// `$` of a bar menubutton: right-click opens `rows()`, read as it opens
export const contextMenu = (rows: () => MenuRow[]) => (self: Gtk.MenuButton) => {
  // on the button inside, which the item's own popover isn't part of
  const button = self.get_first_child()!
  const click = new Gtk.GestureClick({ button: 3 })
  click.set_propagation_phase(Gtk.PropagationPhase.CAPTURE)
  click.connect("pressed", () => {
    const host = (self.get_root() as Gtk.Window | null)?.get_child()
    const [ok, b] = host ? self.compute_bounds(host) : [false, null]
    if (!host || !ok || !b) return
    click.set_state(Gtk.EventSequenceState.CLAIMED)
    self.popdown()
    const list = rows()
    const menu = menuOf(host)
    const centre = b.get_x() + b.get_width() / 2
    menu.at.right = Math.max(0, host.get_width() - centre - WIDTH / 2)
    menu.at.h = list.length * ROW_H + 12
    menu.fill(
      list.map((r) =>
        bloomRow({ text: r.text, icon: r.icon, trail: r.on ? icon("check") : undefined, onClick: () => menu.choose(r.act) }),
      ),
    )
    menu.pop.set_pointing_to(
      new Gdk.Rectangle({ x: Math.round(b.get_x()), y: Math.round(b.get_y()), width: Math.round(b.get_width()), height: Math.round(b.get_height()) }),
    )
    menu.pop.popup()
  })
  button.add_controller(click)
}
