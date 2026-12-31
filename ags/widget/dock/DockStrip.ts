import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import Pango from "gi://Pango"
import { Gdk, Gtk } from "ags/gtk4"
import type { DockFrame, DrawIcon } from "./frame.ts"
import type { Rect } from "./types.ts"
import { thumbRects } from "./minimizeModel.ts"
import { badgeMetrics, barInset, barRect, fillRect } from "./badgeModel.ts"
import { discRect, glyphPx } from "./audioModel.ts"
import { clamp } from "../../service/values"

// The dock's one custom widget. It paints the DockFrame it was given and computes nothing.

export const PROBES = ["body", "dot", "dot-here", "urgent", "badge", "badge-ink", "badge-ring", "audio-ink", "label", "label-ink", "sep", "plate", "track", "track-edge", "progress", "thumb-edge"] as const
type Probe = (typeof PROBES)[number]

const DOT = 4
const GLYPH_REF = 32 // px the speaker glyphs are measured at
const THUMB_RADIUS = 8
// the Trash's lid, in the icon's own 128 units: it hinges at its right end
const LID = { x: 106 / 128, y: 33 / 128, lift: 5 / 128, angle: 26 }

// reused: GTK copies them on every call
const R = new Graphene.Rect()
const P = new Graphene.Point()
const RR = new Gsk.RoundedRect()
const rect = (r: Rect) => R.init(r.x, r.y, r.w, r.h)
const grown = (r: Rect, by: number): Rect => ({ x: r.x - by, y: r.y - by, w: r.w + 2 * by, h: r.h + 2 * by })

export const DockStrip = GObject.registerClass(
  { GTypeName: "AgsDockStrip" },
  class DockStrip extends Gtk.Widget {
    declare _frame: DockFrame | null
    declare _draws: number
    declare _probes: Map<Probe, Gtk.Widget>
    declare _colors: Map<Probe, Gdk.RGBA>
    declare _layouts: Map<string, Pango.Layout>
    declare _inks: Map<Pango.Layout, Rect>
    declare _w: number
    declare _h: number
    declare onResize: ((w: number, h: number) => void) | null

    constructor(probes: Map<Probe, Gtk.Widget>) {
      super()
      this._frame = null
      this._draws = 0
      this._probes = probes
      this._colors = new Map()
      this._layouts = new Map()
      this._inks = new Map()
      this._w = 0
      this._h = 0
      this.onResize = null
      this.set_hexpand(true)
      this.set_vexpand(true)
      this.set_can_target(false)
      this.add_css_class("dock-strip")
      this.connect("map", () => this.readColors())
    }

    get draws() {
      return this._draws
    }

    setFrame(f: DockFrame) {
      this._frame = f
      this.queue_draw()
    }

    readColors() {
      for (const [k, w] of this._probes) this._colors.set(k, w.get_color())
      this.queue_draw()
    }

    vfunc_size_allocate(w: number, h: number, baseline: number) {
      super.vfunc_size_allocate(w, h, baseline)
      if (w === this._w && h === this._h) return
      this._w = w
      this._h = h
      this.onResize?.(w, h)
    }

    vfunc_snapshot(s: Gtk.Snapshot) {
      this._draws++
      const f = this._frame
      if (!f) return
      if (!this._colors.size) this.readColors()
      const c = (k: Probe) => this._colors.get(k)!

      s.push_rounded_clip(RR.init_from_rect(rect(f.body), f.radius))
      s.append_color(c("body"), rect(f.body))
      s.pop()

      if (f.plate) {
        s.push_rounded_clip(RR.init_from_rect(rect(f.plate.rect), f.plate.radius))
        s.append_color(c("plate"), rect(f.plate.rect))
        s.pop()
      }

      for (const sep of f.separators) s.append_color(c("sep"), rect(sep))

      for (const i of f.icons) {
        if (!i.dots.n) continue
        const col = c(i.dots.urgent ? "urgent" : i.dots.here ? "dot-here" : "dot")
        const total = i.dots.n * DOT + (i.dots.n - 1) * DOT
        const bottom = f.position === "bottom"
        for (let n = 0; n < i.dots.n; n++) {
          const along = (bottom ? i.rect.x + i.rect.w / 2 : i.rect.y + i.rect.h / 2) - total / 2 + n * 2 * DOT
          const at: Rect = bottom
            ? { x: along, y: f.body.y + f.body.h - f.pad / 2 - DOT / 2, w: DOT, h: DOT }
            : f.position === "left"
              ? { x: f.body.x + f.pad / 2 - DOT / 2, y: along, w: DOT, h: DOT }
              : { x: f.body.x + f.body.w - f.pad / 2 - DOT / 2, y: along, w: DOT, h: DOT }
          s.push_rounded_clip(RR.init_from_rect(rect(at), DOT / 2))
          s.append_color(col, rect(at))
          s.pop()
        }
      }

      const dpr = this.get_native()?.get_surface()?.get_scale() ?? 1

      for (const i of f.icons) this.picture(s, i, dpr, c)
      // after all the icons, so a neighbour never covers a badge
      for (const i of f.icons) this.marks(s, i, f.size, dpr, c)

      if (f.label) this.label(s, f, c("label"), c("label-ink"))
    }

    /** one icon as the dock draws it, for the minimize effect to hand over to (Effect.ts) */
    paintIcon(s: Gtk.Snapshot, i: DrawIcon, size: number, dpr: number) {
      if (!this._colors.size) this.readColors()
      const c = (k: Probe) => this._colors.get(k)!
      this.picture(s, i, dpr, c)
      this.marks(s, i, size, dpr, c)
    }

    private picture(s: Gtk.Snapshot, i: DrawIcon, dpr: number, c: (k: Probe) => Gdk.RGBA) {
      // LINEAR: the textures are at most twice the drawn size, and mipmaps (TRILINEAR) would mix in a
      // half-size copy, which blurs. Only an icon shrunk further (appearing, leaving) needs them.
      const filtered = (t: Gdk.Texture, r: Rect) =>
        s.append_scaled_texture(t, r.w * dpr * 2 < t.get_width() ? Gsk.ScalingFilter.TRILINEAR : Gsk.ScalingFilter.LINEAR, rect(r))
      const tex = i.exact ?? (i.scale === 1 ? i.rest : (i.hi ?? i.rest))
      if (!tex && !i.thumb) return
      if (i.opacity < 1) s.push_opacity(i.opacity)
      if (i.thumb) {
        const t = thumbRects(i.rect, i.scale, dpr)
        s.push_rounded_clip(RR.init_from_rect(rect(t.picture), THUMB_RADIUS * i.scale))
        if (i.scale === 1 && i.thumbRest) s.append_texture(i.thumbRest, rect(t.picture))
        else s.append_scaled_texture(i.thumb, Gsk.ScalingFilter.TRILINEAR, rect(t.picture))
        s.pop()
        // without an edge a dark window melts into the dock
        const edge = c("thumb-edge")
        s.append_border(RR.init_from_rect(rect(t.picture), THUMB_RADIUS * i.scale), [1, 1, 1, 1], [edge, edge, edge, edge])
        if (tex && i.scale === 1) s.append_texture(tex, rect(t.corner))
        else if (tex) filtered(tex, t.corner)
      } else if (i.lid) this.lidded(s, i.rect, i.lid)
      else if (i.exact) s.append_texture(i.exact, rect(i.rect))
      else filtered(tex!, i.rect)
      if (i.opacity < 1) s.pop()
    }

    /** progress, badge and speaker disc */
    private marks(s: Gtk.Snapshot, i: DrawIcon, size: number, dpr: number, c: (k: Probe) => Gdk.RGBA) {
      if (i.progress === null && i.badge === null && i.audio === null) return
      const z = i.rect.w / size
      const crisp = this.crisp(i, size)
      if (i.progress !== null) {
        s.push_opacity(i.opacity * i.progressAlpha)
        this.progress(s, i.rect, i.progress, size, dpr, crisp, c)
        s.pop()
      }
      if (i.badge !== null) {
        s.push_opacity(i.opacity * i.badgeAlpha)
        this.badge(s, i.rect, i.badge, size, crisp ? dpr : 0, c)
        s.pop()
      }
      if (i.audio !== null) {
        s.push_opacity(i.opacity * i.audioAlpha)
        this.speaker(s, i, size, z, crisp ? dpr : 0, c)
        s.pop()
      }
    }

    // `digits`: a badge's figures, semibold and all one width
    private layoutFor(text: string, px: number, digits = false) {
      const k = `${px}|${digits}|${text}`
      let layout = this._layouts.get(k)
      if (!layout) {
        if (this._layouts.size > 64) {
          this._layouts.clear()
          this._inks.clear()
        }
        layout = this.create_pango_layout(text)
        const d = layout.get_context().get_font_description()?.copy() ?? new Pango.FontDescription()
        d.set_absolute_size(px * Pango.SCALE)
        if (digits) {
          d.set_weight(Pango.Weight.SEMIBOLD)
          const attrs = new Pango.AttrList()
          attrs.insert(Pango.attr_font_features_new("tnum=1"))
          layout.set_attributes(attrs)
        }
        layout.set_font_description(d)
        this._layouts.set(k, layout)
      }
      return layout
    }

    private text(s: Gtk.Snapshot, text: string, ink: Gdk.RGBA, px: number) {
      const layout = this.layoutFor(text, px)
      const [w, h] = layout.get_pixel_size()
      return { w, h, draw: (x: number, y: number) => {
        s.save()
        s.translate(P.init(x, y))
        s.append_layout(layout, ink)
        s.restore()
      } }
    }

    /** the can, then its lid tipped open around its hinge */
    private lidded(s: Gtk.Snapshot, r: Rect, l: NonNullable<DockFrame["icons"][number]["lid"]>) {
      s.append_scaled_texture(l.can, Gsk.ScalingFilter.LINEAR, rect(r))
      const x = r.x + r.w * LID.x
      const y = r.y + r.h * LID.y
      s.save()
      s.translate(P.init(x, y - r.h * LID.lift * l.open))
      s.rotate(LID.angle * l.open)
      s.append_scaled_texture(l.lid, Gsk.ScalingFilter.LINEAR, R.init(r.x - x, r.y - y, r.w, r.h))
      s.restore()
    }

    /** where the glyphs' ink lies in the layout: what the eye centres, unlike the line box */
    private inkOf(layout: Pango.Layout) {
      let ink = this._inks.get(layout)
      if (!ink) {
        const e = layout.get_extents()[0]!
        ink = { x: e.x / Pango.SCALE, y: e.y / Pango.SCALE, w: e.width / Pango.SCALE, h: e.height / Pango.SCALE }
        this._inks.set(layout, ink)
      }
      return ink
    }

    private pill(s: Gtk.Snapshot, r: Rect, color: Gdk.RGBA) {
      s.push_rounded_clip(RR.init_from_rect(rect(r), r.h / 2))
      s.append_color(color, rect(r))
      s.pop()
    }

    /** a dark capsule with a pale hairline, the fill inside it. `crisp`: on whole physical pixels */
    private progress(s: Gtk.Snapshot, icon: Rect, value: number, size: number, dpr: number, crisp: boolean, c: (k: Probe) => Gdk.RGBA) {
      const snapped = (v: number) => (crisp ? Math.round(v * dpr) / dpr : v)
      const snap = (r: Rect): Rect => ({ x: snapped(r.x), y: snapped(r.y), w: snapped(r.w), h: snapped(r.h) })
      const bar = snap(barRect(icon, size))
      const line = 1 / dpr
      // at least a dark pixel between the hairline and the fill
      const inset = Math.max(2 * line, snapped(barInset(icon, size)))
      this.pill(s, bar, c("track"))
      const edge = c("track-edge")
      s.append_border(RR.init_from_rect(rect(bar), bar.h / 2), [line, line, line, line], [edge, edge, edge, edge])
      const fill = fillRect(bar, inset, value)
      if (fill.w > 0) this.pill(s, { ...fill, w: snapped(fill.w) }, c("progress"))
    }

    // at rest the marks go on whole physical pixels; while the zoom or a hop moves them they don't
    private crisp(i: DrawIcon, size: number) {
      return i.exact !== null && Math.abs(i.rect.w / size - 1) < 0.001
    }

    /**
     * A corner mark's capsule, `over` the icon's edges with a `ring` round it: the badge around `text`,
     * or with "0" the disc that matches it. `dpr` 0: don't snap
     */
    private capsule(icon: Rect, text: string, size: number, dpr: number) {
      const m = badgeMetrics(size)
      const layout = this.layoutFor(text, m.px, true)
      const ink = this.inkOf(layout)
      const z = icon.w / size
      let w = Math.max(m.h, ink.w + 2 * m.pad) * z
      let h = m.h * z
      let right = icon.x + icon.w + m.over * z
      let top = icon.y - m.over * z
      let ring = m.ring * z
      if (dpr) {
        const whole = (v: number) => Math.round(v * dpr) / dpr
        // an even difference to the ink, so the same number of pixels lies on both sides of it
        const even = (v: number, inked: number) => {
          const px = Math.round(v * dpr)
          return (px + (Math.abs(px - Math.round(inked * dpr)) % 2)) / dpr
        }
        const circle = w === h
        h = even(h, ink.h)
        w = circle ? h : even(w, ink.w)
        right = whole(right)
        top = whole(top)
        ring = Math.max(1, Math.round(ring * dpr)) / dpr
      }
      return { b: { x: right - w, y: top, w, h }, ring, layout, ink, z }
    }

    private inked(s: Gtk.Snapshot, layout: Pango.Layout, ink: Rect, b: Rect, z: number, dpr: number, color: Gdk.RGBA) {
      let x = b.x + b.w / 2 - (ink.x + ink.w / 2) * z
      let y = b.y + b.h / 2 - (ink.y + ink.h / 2) * z
      if (dpr) {
        x = Math.round(x * dpr) / dpr
        y = Math.round(y * dpr) / dpr
      }
      s.save()
      s.translate(P.init(x, y))
      s.scale(z, z) // one layout per size and text, however far it is magnified
      s.append_layout(layout, color)
      s.restore()
    }

    /** a capsule over the icon's top right corner, at least a circle. `dpr` 0: don't snap */
    private badge(s: Gtk.Snapshot, icon: Rect, text: string, size: number, dpr: number, c: (k: Probe) => Gdk.RGBA) {
      const { b, ring, layout, ink, z } = this.capsule(icon, text, size, dpr)
      this.pill(s, grown(b, ring), c("badge-ring"))
      this.pill(s, b, c("badge"))
      this.inked(s, layout, ink, b, z, dpr, c("badge-ink"))
    }

    /** where an icon's speaker disc is drawn; the controller hit-tests the same rect */
    disc(i: DrawIcon, size: number, dpr = this.crisp(i, size) ? this.dpr() : 0): Rect {
      const twin = this.capsule(i.rect, "0", size, dpr)
      const badge = i.badge === null ? null : this.capsule(i.rect, i.badge, size, dpr)
      // both rings and a pixel of the icon between them
      return discRect(i.rect, twin.b.h, i.rect.y - twin.b.y, badge && badge.b.x, 2 * twin.ring + 1)
    }

    private dpr() {
      return this.get_native()?.get_surface()?.get_scale() ?? 1
    }

    private glyph(name: string, px: number) {
      const k = `glyph|${px}|${name}`
      let layout = this._layouts.get(k)
      if (!layout) {
        layout = this.create_pango_layout(name)
        const d = this._probes.get("audio-ink")!.get_pango_context().get_font_description()!.copy()!
        d.set_absolute_size(px * Pango.SCALE)
        layout.set_font_description(d)
        this._layouts.set(k, layout)
      }
      return layout
    }

    /** the badge's twin on the top left: dark with a pale speaker while playing, inverted when muted */
    private speaker(s: Gtk.Snapshot, i: DrawIcon, size: number, z: number, dpr: number, c: (k: Probe) => Gdk.RGBA) {
      const muted = i.audio === "muted"
      const b = this.disc(i, size, dpr)
      const { ring } = this.capsule(i.rect, "0", size, dpr)
      this.pill(s, grown(b, ring), c("badge-ring"))
      this.pill(s, b, c(muted ? "badge" : "badge-ring"))
      if (!muted) {
        // without an edge the dark disc melts into a dark icon
        const line = 1 / this.dpr()
        const edge = c("track-edge")
        s.append_border(RR.init_from_rect(rect(b), b.h / 2), [line, line, line, line], [edge, edge, edge, edge])
      }
      const name = muted ? "volume_off" : "volume_up"
      const ref = this.inkOf(this.glyph(name, GLYPH_REF))
      const layout = this.glyph(name, glyphPx(badgeMetrics(size).h, ref, GLYPH_REF))
      this.inked(s, layout, this.inkOf(layout), b, z, dpr, c(muted ? "badge-ink" : "audio-ink"))
    }

    private label(s: Gtk.Snapshot, f: DockFrame, fill: Gdk.RGBA, ink: Gdk.RGBA) {
      const l = f.label!
      const t = this.text(s, l.text, ink, 13)
      const w = t.w + 24
      const h = t.h + 12
      const x = l.anchor.x + l.anchor.w / 2 - w / 2
      const y0 = f.position === "bottom" ? l.anchor.y - 8 - h : l.anchor.y + l.anchor.h / 2 - h / 2
      const x0 = f.position === "left" ? l.anchor.x + l.anchor.w + 8 : f.position === "right" ? l.anchor.x - 8 - w : x
      const px = clamp(x0, 0, this._w - w)
      const y = clamp(y0, 0, this._h - h)
      const pill: Rect = { x: px, y, w, h }
      if (l.opacity < 1) s.push_opacity(l.opacity)
      s.push_rounded_clip(RR.init_from_rect(rect(pill), h / 2))
      s.append_color(fill, rect(pill))
      s.pop()
      t.draw(pill.x + 12, pill.y + 6)
      if (l.opacity < 1) s.pop()
    }
  },
)
export type DockStrip = InstanceType<typeof DockStrip>
