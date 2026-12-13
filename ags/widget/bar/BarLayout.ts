import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import { Gtk } from "ags/gtk4"
import { barSlots } from "./barModel"

// Three slots in a row (start, centre, end): the centre child sits at the bar's exact centre,
// whatever the sides hold (barSlots). Sides get their slot and no more, so a long window title
// ellipsizes instead of shoving the clock. Children align themselves inside their slot.
export const BarLayout = GObject.registerClass(
  { GTypeName: "AgsBarLayout" },
  class BarLayout extends Gtk.LayoutManager {
    private kids(widget: Gtk.Widget): Gtk.Widget[] {
      const out: Gtk.Widget[] = []
      for (let c = widget.get_first_child(); c; c = c.get_next_sibling()) if (c.should_layout()) out.push(c)
      return out
    }

    vfunc_measure(widget: Gtk.Widget, orientation: Gtk.Orientation, forSize: number): [number, number, number, number] {
      let min = 0, nat = 0
      const horiz = orientation === Gtk.Orientation.HORIZONTAL
      for (const c of this.kids(widget)) {
        const [cmin, cnat] = c.measure(orientation, horiz ? -1 : forSize)
        if (horiz) { min += cmin; nat += cnat } else { min = Math.max(min, cmin); nat = Math.max(nat, cnat) }
      }
      return [min, nat, -1, -1]
    }

    vfunc_allocate(widget: Gtk.Widget, width: number, height: number, baseline: number) {
      const [start, centre, end] = this.kids(widget)
      if (!centre) return
      const cnat = centre.measure(Gtk.Orientation.HORIZONTAL, -1)[1]
      // the body's CSS margin already insets it: no margin here
      const s = barSlots(width, cnat, 0)
      const put = (c: Gtk.Widget | undefined, span: { x: number; w: number }) => {
        if (!c) return
        const w = Math.max(span.w, c.measure(Gtk.Orientation.HORIZONTAL, -1)[0])
        c.allocate(w, height, baseline, Gsk.Transform.new().translate(new Graphene.Point({ x: span.x, y: 0 })))
      }
      put(start, s.start)
      put(centre, s.centre)
      put(end, s.end)
    }
  },
)
