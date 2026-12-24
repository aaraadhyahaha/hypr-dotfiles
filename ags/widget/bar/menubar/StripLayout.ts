import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import { Gtk } from "ags/gtk4"
import { MENUBAR } from "./config"
import { fitTitles } from "./stripModel"

export type StripParts = {
  left: { widget: Gtk.Widget; keep: boolean }[]
  /** the pips, then the right titles, ending at the right edge */
  right: Gtk.Widget[]
}

const natural = (w: Gtk.Widget) => w.measure(Gtk.Orientation.HORIZONTAL, -1)[1]

// Titles touch, are as tall as the bar and reach its corners. The right side takes what it needs, the left
// side gets the rest. A dropped title is unmapped and lies above the screen, where no hit test finds it.
export const StripLayout = GObject.registerClass(
  { GTypeName: "AgsMenuBarLayout" },
  class StripLayout extends Gtk.LayoutManager {
    parts: StripParts = { left: [], right: [] }

    vfunc_measure(_widget: Gtk.Widget, orientation: Gtk.Orientation, _forSize: number): [number, number, number, number] {
      // the window is as wide as the monitor whatever is on it, and exactly this tall
      return orientation === Gtk.Orientation.HORIZONTAL ? [0, 0, -1, -1] : [MENUBAR.height, MENUBAR.height, -1, -1]
    }

    vfunc_allocate(_widget: Gtk.Widget, width: number, height: number, _baseline: number) {
      const put = (w: Gtk.Widget, x: number, y: number, size: number) =>
        w.allocate(size, height, -1, Gsk.Transform.new().translate(new Graphene.Point({ x, y })))

      const right = this.parts.right.filter((w) => w.should_layout()).map((w) => ({ w, size: natural(w) }))
      const start = width - right.reduce((sum, r) => sum + r.size, 0)
      let x = start
      for (const { w, size } of right) {
        put(w, x, 0, size)
        x += size
      }

      const left = this.parts.left.filter((t) => t.widget.should_layout())
      const sizes = left.map((t) => ({ width: natural(t.widget), keep: t.keep }))
      const shown = fitTitles(sizes, start)
      x = 0
      left.forEach(({ widget }, i) => {
        if (widget.get_child_visible() !== shown[i]) widget.set_child_visible(shown[i])
        put(widget, x, shown[i] ? 0 : -2 * height, sizes[i].width)
        if (shown[i]) x += sizes[i].width
      })
    }
  },
)
