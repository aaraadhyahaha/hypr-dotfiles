import { createState } from "ags"
import { Gtk } from "ags/gtk4"
import { bloomFrame, bloomPopover, type From } from "./bloom"
import { enterWhenInked, warmGlass, LARGE_FLOOR, MODULE_PARAMS } from "./glassPopover"
import GlassSurface from "./GlassSurface"
import { Motion } from "./motion"
import { glassAvailable } from "../bar/glass/lib"
import type { GlassMode } from "../bar/glass/glass"
import { CARD_RADIUS } from "../bar/quicksettings/cc"

// Context menus (core.glass-menu): one card of the bar's glass holding Bloom kit rows
// (bloomRow, bloomSwitchRow, bloomPills, bloomHead). Styles: _glassmenu.scss.
//
// Each menu owns a GL context and compiles a shader once, so keep one per place and refill it
// (`fill`) on every open; never build one per click. The caller parents `pop`.

export type GlassMenu = {
  pop: Gtk.Popover
  panel: Gtk.Box
  fill(children: Gtk.Widget[]): void
}

export function glassMenu({ width, from = "top", position = Gtk.PositionType.BOTTOM, under, wrap = (w) => w }: {
  width: number
  from?: From // the side it arrives from
  position?: Gtk.PositionType
  under?: () => GlassMode // asked as it shows; without it the glass is always "regular"
  wrap?: (surface: Gtk.Widget) => Gtk.Widget // something around the card (the dock's badge)
}): GlassMenu {
  const pop = new Gtk.Popover({ hasArrow: false, position })
  const panel = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2, widthRequest: width })
  panel.add_css_class("bloom")
  panel.add_css_class("menu-card")

  const fill = (children: Gtk.Widget[]) => {
    for (let c = panel.get_first_child(); c; c = panel.get_first_child()) panel.remove(c)
    for (const c of children) panel.append(c)
  }

  if (!glassAvailable()) {
    bloomPopover(pop, wrap(panel), from)
    return { pop, panel, fill }
  }

  const [mode, setMode] = createState<GlassMode>("regular")
  // the card is a shape inside the surface: shapes stay hidden until their ink is judged
  const content = new Gtk.Box()
  content.append(panel)
  const surface = GlassSurface({
    mode: under ? mode : "regular",
    shapes: { "menu-card": CARD_RADIUS },
    radius: CARD_RADIUS,
    itemRadius: 999,
    rim: true,
    params: MODULE_PARAMS,
    tintSpec: LARGE_FLOOR,
    snapIn: true,
    class: "cc-glass",
    children: content as unknown as JSX.Element,
  }) as unknown as Gtk.Widget
  const motion = new Motion({ origin: from })
  motion.append(wrap(surface))
  pop.set_child(motion)
  bloomFrame(pop, motion)
  // runs before the first frame is drawn
  if (under) pop.connect("show", () => setMode(under()))
  enterWhenInked(pop, motion, from)
  warmGlass(pop)
  return { pop, panel, fill }
}

// a hairline between groups of rows
export function menuSep(): Gtk.Widget {
  const s = new Gtk.Box()
  s.add_css_class("pnl-sep")
  return s
}
