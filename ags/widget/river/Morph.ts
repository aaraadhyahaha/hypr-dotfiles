import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import { animationsOn, type Ease } from "../common/motion"

// The pill's glass, whose width glides to what it holds (river.pill). It resizes inside a window that keeps its
// size: a layer that resizes is stretched by Hyprland, and stays as wide as its widest moment.

export const Morph = GObject.registerClass(
  { GTypeName: "AgsRiverMorph" },
  class Morph extends Gtk.Widget {
    declare _child: Gtk.Widget | null
    declare _width: number
    declare _to: number
    declare _tick: number

    /** the width it is at or on its way to, without its padding */
    get target() {
      return this._to ?? 0
    }

    hold(child: Gtk.Widget) {
      this._child = child
      child.set_parent(this)
      this.overflow = Gtk.Overflow.HIDDEN // what doesn't fit yet shows as the glass opens
    }

    jump(width: number) {
      this.stop()
      this._width = this._to = width
      this.queue_resize()
    }

    glide(width: number, duration: number, ease: Ease) {
      if (width === this._to) return
      if (!animationsOn() || !this.get_mapped()) return this.jump(width)
      this.stop()
      const from = this._width ?? width
      this._to = width
      let t0 = -1
      this._tick = this.add_tick_callback((_w, clock) => {
        const now = clock.get_frame_time()
        if (t0 < 0) t0 = now
        const p = Math.min(1, (now - t0) / (duration * 1000))
        this._width = p < 1 ? from + (width - from) * ease(p) : width
        this.queue_resize()
        if (p < 1) return GLib.SOURCE_CONTINUE
        this._tick = 0
        return GLib.SOURCE_REMOVE
      })
    }

    stop() {
      if (this._tick) this.remove_tick_callback(this._tick)
      this._tick = 0
    }

    vfunc_measure(o: Gtk.Orientation, forSize: number): [number, number, number, number] {
      if (o === Gtk.Orientation.VERTICAL) return this._child?.measure(o, -1) ?? [0, 0, -1, -1]
      const w = Math.round(this._width ?? 0)
      return [w, w, -1, -1]
    }

    vfunc_size_allocate(width: number, height: number) {
      if (!this._child) return
      const [least] = this._child.measure(Gtk.Orientation.HORIZONTAL, -1)
      const w = Math.max(least, width)
      // centred, so it opens and closes from the middle
      this._child.allocate(w, height, -1, new Gsk.Transform().translate(new Graphene.Point({ x: (width - w) / 2, y: 0 })))
    }
  },
)
export type Morph = InstanceType<typeof Morph>
