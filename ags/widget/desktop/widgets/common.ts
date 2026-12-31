import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { onCleanup, type Accessor } from "ags"
import { canvas, ring, tween } from "./draw"
import { isoDay } from "../dates"

// Building blocks shared by desktop widgets. Imperative GTK, so each returns a plain widget.

export const label = (text: string | Accessor<string>, cls: string, props: Partial<Gtk.Label.ConstructorProps> = {}) => {
  const l = new Gtk.Label({ xalign: 0, ...props })
  for (const c of cls.split(" ").filter(Boolean)) l.add_css_class(c)
  if (typeof text === "string") l.label = text
  else {
    l.label = text.get()
    onCleanup(text.subscribe(() => (l.label = text.get())))
  }
  return l
}

export const box = (cls: string, vertical = false, spacing = 0, children: Gtk.Widget[] = [], props: Partial<Gtk.Box.ConstructorProps> = {}) => {
  const b = new Gtk.Box({ orientation: vertical ? Gtk.Orientation.VERTICAL : Gtk.Orientation.HORIZONTAL, spacing, ...props })
  for (const c of cls.split(" ").filter(Boolean)) b.add_css_class(c)
  for (const c of children) b.append(c)
  return b
}

// only a name that is cut off has more to say
export function tellIfCut(l: Gtk.Label) {
  l.hasTooltip = true
  l.connect("query-tooltip", (_l, _x, _y, _k, tip: Gtk.Tooltip) => {
    tip.set_text(l.label)
    return l.get_layout().is_ellipsized()
  })
  return l
}

// the bar menus' head, as the Todoist widget has it: a name, a quiet reading, a hairline
export function head(name: string | Accessor<string>, reading: Gtk.Widget[] = [], props: Partial<Gtk.Label.ConstructorProps> = {}) {
  const title = tellIfCut(label(name, "mb-text", { hexpand: true, ellipsize: Pango.EllipsizeMode.END, ...props }))
  return { title, parts: [box("mb-head", false, 0, [title, ...reading]), box("mb-hr")] }
}

// how the menus say there's nothing, or what's wrong: a row, and a note under it
export function notice(title: string, sub = "", off = false) {
  const kids: Gtk.Widget[] = [box(off ? "mb-row off" : "mb-row", false, 0, [label(title, "mb-text", { ellipsize: Pango.EllipsizeMode.END })])]
  // a path has no spaces to wrap at, and an unwrapped one would widen the card
  if (sub) kids.push(label(sub, "mb-note", { wrap: true, wrapMode: Pango.WrapMode.WORD_CHAR, maxWidthChars: 24 }))
  return box("", true, 0, kids, { valign: Gtk.Align.START })
}

// a ring that fills to `frac` (eased), with widgets stacked in its middle
export function Ring(opts: { size: number; width: number; frac: Accessor<number>; cls?: string; center?: Gtk.Widget[] }) {
  let t: ReturnType<typeof tween>
  const area = canvas(
    `dw-ring ${opts.cls ?? ""}`,
    (s, w, h, c) => ring(s, w / 2, h / 2, Math.min(w, h) / 2 - opts.width / 2 - 1, opts.width, t.get(), c),
    { widthRequest: opts.size, heightRequest: opts.size, hexpand: false, vexpand: false },
  )
  t = tween(area, 0)
  // fill from empty the first time it shows, then glide between readings
  const sync = () => t.set(opts.frac.get())
  const m = area.connect("map", sync)
  onCleanup(opts.frac.subscribe(sync))
  onCleanup(() => area.disconnect(m))

  const o = new Gtk.Overlay({ child: area, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
  if (opts.center?.length) {
    const mid = box("dw-ring-center", true, 0, opts.center, { halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
    o.add_overlay(mid)
  }
  return o
}

export function EmptyState(glyph: string, title: string, sub = "") {
  const g = label(glyph, "glyph dw-empty-glyph", { xalign: 0.5 })
  const kids: Gtk.Widget[] = [g, label(title, "dw-empty-title", { xalign: 0.5, wrap: true, justify: Gtk.Justification.CENTER })]
  if (sub) kids.push(label(sub, "dw-empty-sub", { xalign: 0.5, wrap: true, justify: Gtk.Justification.CENTER }))
  return box("dw-empty", true, 4, kids, { valign: Gtk.Align.CENTER, halign: Gtk.Align.CENTER, hexpand: true, vexpand: true })
}

// call `fn` when the date rolls over (checked each minute; cheap)
export function onNewDay(fn: () => void) {
  let day = isoDay(new Date())
  const id = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 60, () => {
    const d = isoDay(new Date())
    if (d !== day) {
      day = d
      fn()
    }
    return GLib.SOURCE_CONTINUE
  })
  onCleanup(() => GLib.source_remove(id))
}
