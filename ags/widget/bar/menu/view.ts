import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import type { Accessor } from "ags"
import { Gtk } from "ags/gtk4"
import { keyText } from "./keys"
import { rowIds, sameRows, type Level, type Pick, type Rect, type Size } from "./menuTrackModel"
import { MENUBAR } from "../menubar/config"
import { coverCss } from "../../media/coverCss"
import type { Item, Player, Row, Toggle } from "./types"
import { clamp, clamp01 } from "../../../service/values"

// Rows as widgets (bar.menu). They take no input of their own: the engine finds what is under the pointer
// from coordinates and calls in here. Heights come from measuring, not from the last layout, so a menu
// can be hit-tested and scrolled in the same turn it was built.

const H = Gtk.Orientation.HORIZONTAL, V = Gtk.Orientation.VERTICAL
export const naturalSize = (w: Gtk.Widget): Size => {
  const width = w.measure(H, -1)[1]
  return { w: width, h: w.measure(V, width)[1] }
}
const at = (x: number, y: number) => Gsk.Transform.new().translate(new Graphene.Point({ x, y }))

// Children go exactly where `place` says, at the size it says, fractions of a px included. (Gtk.Fixed gives
// a child its minimum size, and a right-aligned one would drift when its content changes.)
export const HostLayout = GObject.registerClass(
  { GTypeName: "AgsMenuHostLayout" },
  class HostLayout extends Gtk.LayoutManager {
    places = new Map<Gtk.Widget, (natural: Size) => Rect>()

    vfunc_measure(): [number, number, number, number] {
      return [0, 0, -1, -1]
    }

    vfunc_allocate(widget: Gtk.Widget) {
      for (let c = widget.get_first_child(); c; c = c.get_next_sibling()) {
        const place = this.places.get(c)
        if (!place || !c.should_layout()) continue
        const r = place(naturalSize(c))
        const w = Math.max(r.w, c.measure(H, -1)[0])
        c.allocate(w, Math.max(r.h, c.measure(V, w)[0]), -1, at(r.x, r.y))
      }
    }
  },
)

// a slider's line, and its filled part as wide as the value
const TrackLayout = GObject.registerClass(
  { GTypeName: "AgsMenuTrackLayout" },
  class TrackLayout extends Gtk.LayoutManager {
    value = 0

    vfunc_measure(widget: Gtk.Widget, o: Gtk.Orientation): [number, number, number, number] {
      const n = widget.get_first_child()?.measure(o, -1)[1] ?? 0
      return [n, n, -1, -1]
    }

    vfunc_allocate(widget: Gtk.Widget, width: number, height: number) {
      const line = widget.get_first_child(), fill = widget.get_last_child()
      if (!line || !fill) return
      const h = line.measure(V, -1)[1], y = Math.floor((height - h) / 2)
      line.allocate(width, h, -1, at(0, y))
      fill.allocate(Math.round(width * this.value), h, -1, at(0, y))
    }
  },
)

const label = (cls: string, text: string, props: Partial<Gtk.Label.ConstructorProps> = {}) =>
  new Gtk.Label({ label: text, cssClasses: [cls], xalign: 0, ...props })
const icon = (name: string) => label("mb-i", name, { xalign: 0.5 })
const row = (cls: string, ...kids: Gtk.Widget[]) => {
  const b = new Gtk.Box({ cssClasses: [cls] })
  kids.forEach((k) => b.append(k))
  return b
}

type Drop = () => void
type Slider = { set: (v: number) => void; show: (v: number) => void; drag: (on: boolean) => void }
// what can be pressed inside a row that isn't an item
type Control = { widget: Gtk.Widget; press?: () => void; slider?: Slider }
type Part = {
  widget: Gtk.Widget
  /** follow the row's live values; called again when the rows are read again and draw the same */
  bind?: (r: Row) => Drop | void
  controls?: Control[]
}

function live(v: string | Accessor<string> | undefined, to: Gtk.Label): Drop | void {
  if (v === undefined) return
  if (typeof v === "string") return to.set_label(v)
  const read = () => to.set_label(v.peek())
  read()
  return v.subscribe(read)
}

// `follow` shows a toggle's state and keeps to it
function switchPart(): { widget: Gtk.Widget; follow: (t: Toggle) => Drop } {
  const sw = row("mb-switch", new Gtk.Box({ cssClasses: ["mb-knob"], valign: Gtk.Align.CENTER }))
  sw.valign = Gtk.Align.CENTER
  return {
    widget: sw,
    follow(t) {
      const read = () => (t.on.peek() ? sw.add_css_class("on") : sw.remove_css_class("on"))
      read()
      return t.on.subscribe(read)
    },
  }
}

const END_CHARS = 20 // a long device name must not stretch the menu

function itemPart(r: Item, iconColumn: boolean): Part {
  const lead = r.icon ?? (r.on ? "check" : "")
  const w = row("mb-row")
  if (r.off) w.add_css_class("off")
  if (r.sub) w.add_css_class("more")
  if (iconColumn) {
    const l = icon(lead)
    l.add_css_class("mb-lead")
    w.append(l)
  }
  w.append(label("mb-text", r.text, { hexpand: true, ellipsize: 3 })) // 3: END
  const end = r.end ?? keyText(r.key)
  if (end) w.append(label("mb-end", end, { ellipsize: 3, maxWidthChars: END_CHARS }))
  // a row with its own icon keeps it, and has the check at the end
  const tail = [r.lock && "lock", r.icon && r.on && "check"].filter(Boolean) as string[]
  if (tail.length) w.append(row("mb-tail", ...tail.map(icon)))
  if (r.sub) {
    const go = icon("chevron_right")
    go.add_css_class("mb-go")
    w.append(go)
  }
  if (r.toggle) {
    // no control of its own: the whole row flips it, on release like any row
    const sw = switchPart()
    w.append(sw.widget)
    return { widget: w, bind: (now) => (now.kind === "item" && now.toggle ? sw.follow(now.toggle) : undefined) }
  }
  return { widget: w }
}

function headPart(r: Extract<Row, { kind: "head" }>): Part {
  const w = row("mb-head", label("mb-text", r.text, { hexpand: true }))
  if (r.toggle) {
    let toggle = r.toggle
    const sw = switchPart()
    w.append(sw.widget)
    return {
      widget: w,
      controls: [{ widget: sw.widget, press: () => toggle.set(!toggle.on.peek()) }],
      bind(now) {
        if (now.kind !== "head" || !now.toggle) return
        toggle = now.toggle
        return sw.follow(toggle)
      },
    }
  }
  if (r.note === undefined) return { widget: w }
  const note = label("mb-reading", "")
  w.append(note)
  return { widget: w, bind: (now) => (now.kind === "head" ? live(now.note, note) : undefined) }
}

function sliderPart(r: Extract<Row, { kind: "slider" }>): Part {
  const layout = new TrackLayout()
  const track = row("mb-track", new Gtk.Box({ cssClasses: ["mb-line"] }), new Gtk.Box({ cssClasses: ["mb-line", "mb-fill"] }))
  track.set_layout_manager(layout)
  track.hexpand = true
  track.valign = Gtk.Align.CENTER
  const pair = r.icons
  const lead = r.name !== undefined ? label("mb-name", r.name, { ellipsize: 3 }) : icon("")
  if (!pair && r.name === undefined) lead.add_css_class("mb-lead")
  const reading = label("mb-reading", "", { xalign: 1 })
  const w = pair ? row("mb-slider", icon(pair[0]), track, icon(pair[1])) : row("mb-slider", lead, track, reading)
  if (!pair) w.add_css_class("lean")
  const show = (v: number) => {
    layout.value = clamp01(v || 0)
    reading.set_label(`${Math.round(layout.value * 100)}%`)
    track.queue_allocate()
  }
  let now = r, dragging = false
  return {
    widget: w,
    controls: [{
      widget: track,
      // under the pointer the line shows the pointer; what the service answers comes later
      slider: { show, set: (v) => now.set(v), drag: (on) => (dragging = on) },
    }],
    bind(next) {
      if (next.kind !== "slider") return
      now = next
      const { value } = next
      const read = () => dragging || show(value.peek())
      read()
      const drops = [value.subscribe(read), live(next.lead, lead)]
      return () => drops.forEach((d) => d?.())
    },
  }
}

function playerPart(r: Player): Part {
  let now = r
  const art = new Gtk.Box({ cssClasses: ["mb-art"], valign: Gtk.Align.CENTER, overflow: Gtk.Overflow.HIDDEN })
  if (r.cover) {
    const css = new Gtk.CssProvider()
    css.load_from_string(`* { ${coverCss(r.cover)} }`)
    art.get_style_context().add_provider(css, Gtk.STYLE_PROVIDER_PRIORITY_USER)
  } else {
    const note = icon("music_note")
    note.hexpand = true
    art.append(note)
  }
  const line = (cls: string, text: string) => label(cls, text, { ellipsize: 3, maxWidthChars: 13 })
  const who = new Gtk.Box({ orientation: V, valign: Gtk.Align.CENTER, hexpand: true })
  who.append(line("mb-song", r.title))
  if (r.artist) who.append(line("mb-artist", r.artist))
  const button = (name: string, press: () => void) => {
    const g = icon(name)
    g.add_css_class("mb-key")
    g.valign = Gtk.Align.CENTER
    return { widget: g, press }
  }
  const play = button("play_arrow", () => now.toggle())
  const controls = [button("skip_previous", () => now.previous()), play, button("skip_next", () => now.next())]
  return {
    widget: row("mb-player", art, who, ...controls.map((c) => c.widget)),
    controls,
    bind(next) {
      if (next.kind !== "player") return
      now = next
      const { playing } = next
      const read = () => play.widget.set_label(playing.peek() ? "pause" : "play_arrow")
      read()
      return playing.subscribe(read)
    },
  }
}

function part(r: Row, iconColumn: boolean): Part {
  switch (r.kind) {
    case "sep": return { widget: row("mb-hr") }
    case "label": return { widget: label("mb-label", r.text) }
    case "note": {
      const l = label("mb-note", "")
      return { widget: l, bind: (now) => (now.kind === "note" ? live(now.text, l) : undefined) }
    }
    case "head": return headPart(r)
    case "slider": return sliderPart(r)
    case "player": return playerPart(r)
    case "item": return itemPart(r, iconColumn)
  }
}

export class MenuView {
  readonly widget = new Gtk.Box({ cssClasses: ["mb-menu"], visible: false, canFocus: false })
  items: Item[] = []
  picks: Pick[] = []
  sel = -1
  private box = new Gtk.Box({ orientation: V })
  // scrolls only when the engine says so: no bar, no glide, no overshoot
  private port = new Gtk.ScrolledWindow({
    hscrollbarPolicy: Gtk.PolicyType.NEVER, vscrollbarPolicy: Gtk.PolicyType.EXTERNAL,
    propagateNaturalHeight: true, propagateNaturalWidth: true, hexpand: true, vexpand: true, child: this.box,
  })
  private rows: Row[] = []
  private ids: string[] = []
  private parts: Part[] = []
  private itemParts: Part[] = []
  private drops: Drop[] = []
  private scroll = 0
  private widest = 0

  constructor(width = 0) {
    if (width) this.box.widthRequest = width - 2 * MENUBAR.inset
    this.widget.append(this.port)
  }

  /** show these rows. The selection stays on its row by id; false when that row can't be selected any more */
  set(rows: Row[]): boolean {
    const id = this.ids[this.sel]
    const same = this.rows.length > 0 && sameRows(this.rows, rows)
    this.rows = rows
    this.items = rows.filter((r): r is Item => r.kind === "item")
    this.ids = rowIds(this.items)
    this.picks = this.items.map((r) => ({ text: r.text, off: !!r.off, sub: !!r.sub }))
    this.unbind()
    if (!same) this.draw()
    rows.forEach((r, i) => {
      const drop = this.parts[i].bind?.(r)
      if (drop) this.drops.push(drop)
    })
    if (same) return true
    this.widget.visible = rows.length > 0
    if (id === undefined) return true
    const k = this.ids.indexOf(id)
    this.select(k >= 0 && !this.picks[k].off ? k : -1)
    return this.sel >= 0
  }

  private draw() {
    this.sel = -1
    for (const p of this.parts) this.box.remove(p.widget)
    const iconColumn = this.items.some((r) => r.icon || r.on !== undefined)
    this.parts = this.rows.map((r) => part(r, iconColumn))
    this.itemParts = this.parts.filter((_, i) => this.rows[i].kind === "item")
    for (const p of this.parts) this.box.append(p.widget)
  }

  private unbind() {
    this.drops.forEach((d) => d())
    this.drops = []
  }

  destroy() {
    this.unbind()
  }

  select(k: number) {
    if (k === this.sel) return
    this.itemParts[this.sel]?.widget.remove_css_class("sel")
    this.sel = k
    this.itemParts[k]?.widget.add_css_class("sel")
  }

  /** what it wants to be. It never gets narrower while open: a right-aligned menu's rows would jump */
  size(natural = naturalSize(this.widget)): Size {
    this.widest = Math.max(this.widest, natural.w)
    return { w: this.widest, h: natural.h }
  }

  /** where everything is, the menu being at `box` */
  level(box: Rect): Level {
    const pad = MENUBAR.inset, w = box.w - 2 * pad
    const view = { x: box.x + pad, y: box.y + pad, w, h: box.h - 2 * pad }
    const { tops, height } = this.tops(w)
    this.scroll = clamp(this.scroll, 0, height - view.h)
    const rows = tops.filter((_, i) => this.rows[i].kind === "item").map((t) => ({ x: view.x, y: view.y + t.top - this.scroll, w, h: t.h }))
    return { box, view, rows }
  }

  private tops(w: number) {
    let height = 0
    const tops = this.parts.map((p) => {
      const h = p.widget.measure(V, w)[1], top = height
      height += h
      return { top, h }
    })
    return { tops, height }
  }

  /** where row `k` lies in the whole length, and that length */
  span(k: number, box: Rect) {
    const { tops, height } = this.tops(box.w - 2 * MENUBAR.inset)
    const t = tops[this.parts.indexOf(this.itemParts[k])]
    const can = this.picks.flatMap((p, i) => (p.off ? [] : [i]))
    return { row: { ...t, first: k === can[0], last: k === can.at(-1) }, view: box.h - 2 * MENUBAR.inset, content: height, scroll: this.scroll }
  }

  /** true when it moved */
  scrollTo(v: number, box: Rect): boolean {
    const max = Math.max(0, this.tops(box.w - 2 * MENUBAR.inset).height - (box.h - 2 * MENUBAR.inset))
    const next = Math.round(clamp(v, 0, max))
    if (next === this.scroll) return false
    this.scroll = next
    this.port.vadjustment.value = next
    return true
  }
  get scrolled() {
    return this.scroll
  }

  /** the switch or slider at this point of `host`. Asked on a press, so the layout is there */
  control(x: number, y: number, host: Gtk.Widget): { control: Control; bounds: Rect } | null {
    for (const control of this.parts.flatMap((p) => p.controls ?? [])) {
      const [ok, b] = control.widget.compute_bounds(host)
      if (ok && b.contains_point(new Graphene.Point({ x, y })))
        return { control, bounds: { x: b.get_x(), y: b.get_y(), w: b.get_width(), h: b.get_height() } }
    }
    return null
  }
}
