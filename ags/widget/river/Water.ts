import { Gdk, Gtk } from "ags/gtk4"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import Pango from "gi://Pango"
import { circle, point, roundRect, stroke } from "../desktop/widgets/draw"
import { WATER, type RGB, type Scene, type XY } from "./meanderModel"

// Draws the river of meanderModel.ts (river.pill) on `w`, whose CSS gives the letters their font. The symbol font comes
// from `symbol`, a label with the class .icon.

const rgba = ([r, g, b]: RGB, alpha: number) => new Gdk.RGBA({ red: r / 255, green: g / 255, blue: b / 255, alpha })
// Paths are given to GTK as text, one call for a shape instead of a hundred, and in whole numbers of 1/64 px: writing and
// reading those takes half the time of decimals. `paint` scales them back.
const FINE = 64
const outline = (p: XY[]) => {
  let d = "M"
  for (const [x, y] of p) d += `${(x * FINE) | 0} ${(y * FINE) | 0} `
  return Gsk.Path.parse(`${d}Z`)
}
const rect = (x: number, y: number, w: number, h: number) => new Graphene.Rect().init(x, y, w, h)

export function water(w: Gtk.Widget, symbol: Gtk.Label) {
  const RIM = stroke(FINE)
  const RING = stroke(2)
  const layouts = new Map<string, Pango.Layout>()

  function layout(text: string, from: Gtk.Widget = w) {
    const key = `${from === w ? "" : "icon "}${text}`
    let l = layouts.get(key)
    if (!l) {
      l = from.create_pango_layout(text)
      if (from === w) l.get_context().set_round_glyph_positions(false)
      layouts.set(key, l)
    }
    return l
  }
  // asked for every letter in every frame, so kept here instead of in GTK
  const widths = new Map<string, number>()
  function measure(text: string) {
    let v = widths.get(text)
    if (v === undefined) widths.set(text, (v = layout(text).get_size()[0] / Pango.SCALE))
    return v
  }
  let high = 0 // px, a line of text

  const fill = (s: Gtk.Snapshot, p: XY[], colour: RGB, alpha: number) => {
    const path = outline(p)
    if (path) s.append_fill(path, Gsk.FillRule.WINDING, rgba(colour, alpha))
  }

  function paint(s: Gtk.Snapshot, q: Scene) {
    s.save()
    s.scale(1 / FINE, 1 / FINE)
    const bank = outline(q.bank)
    if (bank) {
      s.append_fill(bank, Gsk.FillRule.WINDING, rgba(WATER.ground, 0.9 * q.alpha))
      s.append_stroke(bank, RIM, rgba(WATER.rim, 0.15 * q.alpha))
    }
    for (const f of q.water) fill(s, f.points, f.colour, f.alpha)

    const { parts, colour, turn } = q.stem
    for (const p of parts) {
      if (!turn) {
        fill(s, p, colour, q.alpha)
        continue
      }
      const path = outline(p)
      if (!path) continue
      const stop = (offset: number, c: RGB) => new Gsk.ColorStop({ offset, color: rgba(c, q.alpha) })
      const at = Math.min(1, turn.edge), before = Math.min(1, Math.max(0, turn.edge - 0.2))
      s.push_fill(path, Gsk.FillRule.WINDING)
      s.append_linear_gradient(path.get_bounds()[1], point(turn.from * FINE, 0), point(turn.to * FINE, 0),
        [stop(0, turn.colour), stop(before, turn.colour), stop(at, turn.edge >= 1.2 ? turn.colour : colour)])
      s.pop()
    }
    s.restore()

    if (q.cut) s.append_fill(roundRect(q.cut.x - 1.5, q.cut.y - 3.5, 3, 7, 1.5), Gsk.FillRule.WINDING, rgba(WATER.rust, q.alpha))
    for (const d of q.drops) {
      s.save()
      s.translate(point(d.x, d.y))
      s.scale(1, d.ry / d.rx)
      s.append_fill(circle(0, 0, d.rx), Gsk.FillRule.WINDING, rgba(WATER.white, q.alpha))
      s.restore()
    }
    if (q.ring) {
      const c = circle(q.ring.x, q.ring.y, q.ring.r)
      s.append_fill(c, Gsk.FillRule.WINDING, rgba(WATER.ground, q.ring.alpha))
      s.append_stroke(c, RING, rgba(WATER.white, q.ring.alpha))
    }
    if (!q.letters.length && !q.note) return
    s.push_clip(rect(q.clip.x1, q.clip.y - 22, q.clip.x2 - q.clip.x1, 44))
    high ||= layout("0").get_size()[1] / Pango.SCALE
    for (const l of q.letters) {
      s.save()
      s.translate(point(l.x, l.y))
      s.rotate((l.angle * 180) / Math.PI)
      s.translate(point(-measure(l.c) / 2, -high / 2))
      s.append_layout(layout(l.c), rgba(l.colour, l.alpha))
      s.restore()
    }
    if (q.note) {
      const { icon, text, alert, x, y, alpha } = q.note
      write(s, layout(icon, symbol), x + 7, y - 5, 0.5, alert ? WATER.rust : WATER.ink, alpha)
      write(s, layout(text), x + 24, y - 4.5, 0, WATER.ink, alpha)
    }
    s.pop()
  }
  /** `at`: how much of the text lies before x */
  function write(s: Gtk.Snapshot, l: Pango.Layout, x: number, y: number, at: number, colour: RGB, alpha: number) {
    const [tw, th] = l.get_size()
    s.save()
    s.translate(point(x - (at * tw) / Pango.SCALE, y - th / Pango.SCALE / 2))
    s.append_layout(l, rgba(colour, alpha))
    s.restore()
  }

  return { paint, measure }
}
