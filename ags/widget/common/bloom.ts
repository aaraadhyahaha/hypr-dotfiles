import Gio from "gi://Gio"
import GdkPixbuf from "gi://GdkPixbuf"
import Pango from "gi://Pango"
import { Accessor } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import { Motion, ENTER, EASE, MOTION, onShow, type Anim } from "./motion"
import { toneFromPixels, TONES, type Tone } from "./bloomModel"

// Bloom (core.bloom): solid, toned menus and popovers. Factories return plain GTK widgets, so TSX
// can embed them; the look is styles/_bloom.scss. The subagent-facing reference is the Bloom plan's
// kit.md: keep the two in step.
export type { Tone }
export type Val<T> = T | Accessor<T>
export type From = "top" | "top-left" | "top-right" | "bottom" | "left" | "right"

// transparent room around a panel, so the bloom's overshoot isn't clipped by the popup surface
// (_bloom.scss $bloom-bleed takes it back off the popover's offset)
const BLEED = 6

// apply `v` now, and while `w` is mapped follow it if it's an accessor
function follow<T>(w: Gtk.Widget, v: Val<T>, apply: (x: T) => void) {
  if (!(v instanceof Accessor)) return apply(v)
  apply(v.get())
  let unsub: (() => void) | null = null
  w.connect("map", () => {
    apply(v.get())
    unsub ??= v.subscribe(() => apply(v.get()))
  })
  w.connect("unmap", () => {
    unsub?.()
    unsub = null
  })
}

const toggle = (w: Gtk.Widget, cls: string, on: boolean) => (on ? w.add_css_class(cls) : w.remove_css_class(cls))

export function setTone(w: Gtk.Widget, tone: Tone) {
  for (const t of TONES) w.remove_css_class(`tone-${t}`)
  w.add_css_class(`tone-${tone}`)
}

const label = (text: Val<string>, cls: string, xalign = 0) => {
  const l = new Gtk.Label({ xalign, ellipsize: Pango.EllipsizeMode.END })
  l.add_css_class(cls)
  follow(l, text, (s) => l.set_label(s))
  return l
}

// an Inlay symbol (same glyphs as common/Icon.tsx)
export function icon(name: Val<string>, fill = false): Gtk.Label {
  const l = new Gtk.Label()
  l.add_css_class("icon")
  if (fill) l.add_css_class("fill")
  follow(l, name, (s) => l.set_label(s))
  return l
}

// ── popovers ────────────────────────────────────────────────────────────────

const largeEnter = (from: From): Anim => {
  const d = 24
  const pose =
    from === "bottom" ? { y: d } : from === "left" ? { x: -d } : from === "right" ? { x: d } : { y: -d }
  return { ...ENTER.bloomLarge, from: pose }
}

// a Bloom popover without its entrance: no arrow, and the bleed round its Motion
export function bloomFrame(pop: Gtk.Popover, motion: Motion) {
  pop.add_css_class("bloom-pop")
  pop.set_has_arrow(false)
  motion.set_margin_top(BLEED)
  motion.set_margin_bottom(BLEED)
  motion.set_margin_start(BLEED)
  motion.set_margin_end(BLEED)
}

// TSX popovers: grow out of `from` with a small overshoot each time `pop` shows.
// A `large` panel (Control Center, date menu) only slides: scaling it costs frames.
export function bloomEnter(pop: Gtk.Popover, motion: Motion, from: From) {
  bloomFrame(pop, motion)
  motion.origin = from
  const panel = motion.get_first_child()
  const anim = panel?.has_css_class("large") ? largeEnter(from) : ENTER.bloom
  onShow(pop, motion, anim)
}

// imperative popovers: `panel` becomes the popover's child, inside a Motion
export function bloomPopover(pop: Gtk.Popover, panel: Gtk.Widget, from: From) {
  const motion = new Motion({ origin: from })
  motion.append(panel)
  pop.set_child(motion)
  bloomEnter(pop, motion, from)
}

// ── rows, tiles, pills ──────────────────────────────────────────────────────

type RowProps = {
  text: Val<string>
  icon?: Val<string>
  lead?: Gtk.Widget
  sub?: Val<string>
  trail?: Gtk.Widget
  tone?: Tone
  onClick: () => void
}

// a 36px pill row: icon (or `lead`) · text over an optional sub line · `trail`. Hover fills the tone.
export function bloomRow({ text, icon: name, lead, sub, trail, tone, onClick }: RowProps): Gtk.Button {
  const main = new Gtk.Box({ spacing: 11, hexpand: true })
  main.add_css_class("bloom-row-main")
  const front = lead ?? (name !== undefined ? icon(name) : null)
  if (front) main.append(front)
  const words = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.CENTER, hexpand: true })
  words.append(label(text, "bloom-row-text"))
  if (sub !== undefined) words.append(label(sub, "bloom-sub"))
  main.append(words)

  const body = new Gtk.Box({ spacing: 8 })
  body.append(main)
  if (trail) {
    trail.set_valign(Gtk.Align.CENTER)
    body.append(trail)
  }
  const b = new Gtk.Button({ child: body })
  b.add_css_class("bloom-row")
  if (sub !== undefined) b.add_css_class("two-line")
  if (tone) setTone(b, tone)
  b.connect("clicked", onClick)
  return b
}

// a row with a real switch at its end; the whole row toggles
export function bloomSwitchRow({
  text,
  on,
  onToggle,
  icon: name,
  tone,
}: {
  text: Val<string>
  on: Accessor<boolean>
  onToggle: (next: boolean) => void
  icon?: string
  tone?: Tone
}): Gtk.Button {
  // the knob only moves by halign if it expands; the explicit false stops that reaching the row
  const knob = new Gtk.Box({ halign: Gtk.Align.START, hexpand: true })
  knob.add_css_class("knob")
  const track = new Gtk.Box({ hexpand: false, valign: Gtk.Align.CENTER })
  track.add_css_class("bloom-switch")
  track.append(knob)
  const b = bloomRow({ text, icon: name, trail: track, tone, onClick: () => onToggle(!on.get()) })
  follow(b, on, (v) => {
    toggle(track, "on", v)
    knob.set_halign(v ? Gtk.Align.END : Gtk.Align.START)
  })
  return b
}

// a 74px tile: tone icon over its label on a tint, key hint top right
export function bloomTile({
  icon: name,
  text,
  hint,
  tone,
  onClick,
}: {
  icon: string
  text: string
  hint?: string
  tone: Tone
  onClick: () => void
}): Gtk.Button {
  const col = new Gtk.Box({
    orientation: Gtk.Orientation.VERTICAL,
    spacing: 6,
    halign: Gtk.Align.START,
    valign: Gtk.Align.CENTER,
  })
  const glyph = icon(name)
  glyph.set_halign(Gtk.Align.START)
  col.append(glyph)
  col.append(label(text, "bloom-tile-text"))
  const over = new Gtk.Overlay({ child: col })
  if (hint) {
    const h = label(hint, "bloom-hint", 1)
    h.set_halign(Gtk.Align.END)
    h.set_valign(Gtk.Align.START)
    over.add_overlay(h)
  }
  const b = new Gtk.Button({ child: over, hexpand: true })
  b.add_css_class("bloom-tile")
  setTone(b, tone)
  b.connect("clicked", onClick)
  return b
}

// segmented pills: the picked one is filled with its tone
export function bloomPills({
  items,
  value,
  onPick,
}: {
  items: { value: string; text: string; icon?: string; tone?: Tone }[]
  value: Accessor<string>
  onPick: (value: string) => void
}): Gtk.Box {
  const box = new Gtk.Box({ spacing: 4, homogeneous: true })
  box.add_css_class("bloom-pills")
  const buttons = items.map((it) => {
    const inner = new Gtk.Box({ spacing: 6, halign: Gtk.Align.CENTER })
    if (it.icon) inner.append(icon(it.icon))
    inner.append(label(it.text, "bloom-pill-text"))
    const b = new Gtk.Button({ child: inner })
    b.add_css_class("bloom-pill")
    if (it.tone) setTone(b, it.tone)
    b.connect("clicked", () => onPick(it.value))
    box.append(b)
    return b
  })
  follow(box, value, (v) => buttons.forEach((b, i) => toggle(b, "on", items[i].value === v)))
  return box
}

// a centred header on the tone's wash: title over an optional sub line. Never hovers.
export function bloomHead({ title, sub }: { title: Val<string>; sub?: Val<string> }): Gtk.Box {
  const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2 })
  box.add_css_class("bloom-head")
  box.append(label(title, "bloom-title", 0.5))
  if (sub !== undefined) box.append(label(sub, "bloom-sub", 0.5))
  return box
}

// a 68px image tilted over the panel's top edge (half above it). The room above the panel is
// transparent, so the popover's surface carries it. The image swings in each time it maps.
export const BADGE = 68
export function bloomBadge(panel: Gtk.Widget, image: Gtk.Widget): Gtk.Widget {
  panel.add_css_class("badged")
  panel.set_margin_top(BADGE / 2)
  const m = new Motion({ origin: "center", halign: Gtk.Align.CENTER, valign: Gtk.Align.START })
  m.add_css_class("bloom-badge")
  m.set_size_request(BADGE, BADGE)
  image.set_size_request(BADGE, BADGE)
  m.append(image)
  const REST = { rot: -5 }
  m.set(REST)
  m.connect("map", () =>
    m.animate({ from: { y: 38, rot: 10 }, to: REST, duration: MOTION.enter * 1.3, ease: EASE.pop }),
  )
  const over = new Gtk.Overlay({ child: panel })
  over.add_overlay(m)
  return over
}

// ── tones from images ───────────────────────────────────────────────────────

const SAMPLE = 24
const cache = new Map<string, Tone>()

function toneOfPixbuf(pb: GdkPixbuf.Pixbuf): Tone {
  const w = pb.get_width()
  const h = pb.get_height()
  const n = pb.get_n_channels()
  const stride = pb.get_rowstride()
  const src = pb.get_pixels()
  const alpha = pb.get_has_alpha()
  const rgba = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const s = y * stride + x * n
      const d = (y * w + x) * 4
      rgba[d] = src[s]
      rgba[d + 1] = src[s + 1]
      rgba[d + 2] = src[s + 2]
      rgba[d + 3] = alpha ? src[s + 3] : 255
    }
  return toneFromPixels(rgba)
}

// the tone an image file reads as (album art, an icon file); unreadable or null → slate
export function toneOfFile(path: string | null): Tone {
  if (!path) return "slate"
  try {
    // keyed on the modification time too: a file rewritten in place is read again, a failure is not kept
    const info = Gio.File.new_for_path(path).query_info("time::modified,time::modified-usec", Gio.FileQueryInfoFlags.NONE, null)
    const key = `${path}\n${info.get_attribute_uint64("time::modified")}.${info.get_attribute_uint32("time::modified-usec")}`
    const hit = cache.get(key)
    if (hit) return hit
    const tone = toneOfPixbuf(GdkPixbuf.Pixbuf.new_from_file_at_scale(path, SAMPLE, SAMPLE, true))
    cache.set(key, tone)
    return tone
  } catch {
    // missing, or not an image GdkPixbuf can read
    return "slate"
  }
}

// the tone an app's icon reads as, through the current icon theme
export function toneOfIcon(gicon: Gio.Icon | null): Tone {
  if (!gicon) return "slate"
  const display = Gdk.Display.get_default()
  if (!display) return "slate"
  const theme = Gtk.IconTheme.get_for_display(display)
  const file = theme.lookup_by_gicon(gicon, SAMPLE, 1, Gtk.TextDirection.NONE, 0).get_file()
  return toneOfFile(file?.get_path() ?? null)
}

// a wallpaper or window thumbnail: decoded near its shown size (2× for fractional scales),
// cover-fit and clipped to the rounded `.bloom-thumb` box
export function bloomThumb(path: string, width: number, height: number): Gtk.Widget {
  const pic = new Gtk.Picture({ contentFit: Gtk.ContentFit.COVER, canShrink: true })
  try {
    const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(path)
    const f = w && h ? Math.min(1, Math.max((width * 2) / w, (height * 2) / h)) : 1
    const pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(path, Math.round(w * f), Math.round(h * f), true)
    pic.set_paintable(Gdk.Texture.new_for_pixbuf(pb))
  } catch {
    // leave it empty: the box's tint shows
  }
  // a picture asks for its texture's size: as an overlay child it can't widen what holds it
  const box = new Gtk.Overlay({ overflow: Gtk.Overflow.HIDDEN, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
  box.set_child(new Gtk.Box({ widthRequest: width, heightRequest: height }))
  box.add_css_class("bloom-thumb")
  box.add_overlay(pic)
  return box
}
