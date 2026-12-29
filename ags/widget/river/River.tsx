import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { timeout } from "ags/time"
import cairo from "cairo"
import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import AstalHyprland from "gi://AstalHyprland"
import { listenToRiver } from "../../service/river"
import { openPopovers } from "../common/bloom"
import { ENTER, Motion, MOTION } from "../common/motion"
import { canvas, ink, point, type Paint } from "../desktop/widgets/draw"
import { dockInset } from "../dock/visibility"
import { box, history, IDLE, meter, PIECE, place, river, SIZE, spots, step, view, writing } from "./riverModel"
import type { Box, Message, Spot, State, Thing, View } from "./riverModel"

// River's pill (river.pill): that it listens, how loud, and what went wrong. The words themselves appear at the cursor.
// It never takes focus or clicks. What to show and where is decided in riverModel.ts.

const LOOK = 150 // ms between two looks at what is in the way
const WARM = 2000 // ms after the start
const RISE = 8 // px, $river-rise: the room around the pill in which it arrives

const now = () => GLib.get_monotonic_time() / 1000

const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
const ANCHOR: Record<Spot, Astal.WindowAnchor> = {
  bottom: BOTTOM, top: TOP,
  "bottom-left": BOTTOM | LEFT, "bottom-right": BOTTOM | RIGHT, "top-left": TOP | LEFT, "top-right": TOP | RIGHT,
}

/** where the shell's own layers are, by namespace, on the screen in use */
function layers(): Map<string, Box> {
  const hypr = AstalHyprland.get_default()
  const m = hypr.get_focused_monitor()
  const levels = JSON.parse(hypr.message("j/layers"))[m.name]?.levels ?? {}
  const all = (Object.values(levels) as { x: number; y: number; w: number; h: number; namespace: string }[][]).flat()
  return new Map(all.map((l) => [l.namespace, { x: l.x - m.x, y: l.y - m.y, w: l.w, h: l.h }]))
}

/** the shell's notifications and open menus */
function shellThings(): Thing[] {
  const out: Thing[] = []
  const wins = app.get_windows() as Astal.Window[]
  const pops = openPopovers()
  const hosts = wins.filter((w) => w.visible && w.name === "menubar-host")
  if (!pops.length && !hosts.length && !app.get_window("toasts")?.visible) return out
  const at = layers()
  const toasts = at.get("toasts")
  if (toasts) out.push({ kind: "toast", ...toasts })
  // the menu bar's menus lie in one layer as big as the screen
  for (const w of hosts)
    for (let c = w.get_child()?.get_first_child() ?? null; c; c = c.get_next_sibling()) {
      const [ok, b] = c.compute_bounds(w)
      if (ok && c.visible && b.get_height() > 1) out.push({ kind: "menu", x: b.get_x(), y: b.get_y(), w: b.get_width(), h: b.get_height() })
    }
  for (const pop of pops) {
    const s = pop.get_surface() as Gdk.Popup | null
    const layer = at.get((pop.get_parent()?.get_root() as Astal.Window | null)?.namespace ?? "")
    if (s && layer) out.push({ kind: "menu", x: layer.x + s.get_position_x(), y: layer.y + s.get_position_y(), w: s.get_width(), h: s.get_height() })
  }
  return out
}

export default function River() {
  let state: State = IDLE
  let shown: View | null = null
  let spot: Spot | null = null
  let since = 0
  let where: Extract<Message, { t: "place" }> | null = null
  let looking = 0 // the timer while the pill is up
  let moving = 0 // the pause between two places
  let ear = meter()
  let levels: number[] = []
  let heardAt = 0
  let tick = 0

  const paint: Paint = (s, w, h, c) => {
    const edge = river(levels, w, now() - heardAt)
    // as text: one call into GTK a frame instead of two hundred
    const to = ([x, y]: [number, number]) => `${x.toFixed(2)} ${y.toFixed(2)}`
    const upper = edge.map(([x, a]) => to([x, h / 2 - a]))
    const lower = edge.reverse().map(([x, a]) => to([x, h / 2 + a]))
    const path = Gsk.Path.parse(`M ${[...upper, ...lower].join(" L ")} Z`)
    if (!path) return
    s.push_fill(path, Gsk.FillRule.WINDING)
    const stop = (offset: number, alpha: number) => new Gsk.ColorStop({ offset, color: ink(c, alpha) })
    s.append_linear_gradient(new Graphene.Rect().init(0, 0, w, h), point(0, 0), point(w, 0), [stop(0, 0), stop(0.4, 0.85), stop(1, 1)])
    s.pop()
  }

  const voice = canvas("river-voice", paint, { contentWidth: 56, contentHeight: 24, vexpand: false, valign: Gtk.Align.CENTER })
  const icon = new Gtk.Label({ cssClasses: ["icon", "fill"], hexpand: true, halign: Gtk.Align.END })
  const text = new Gtk.Label()
  const words = new Motion({ halign: Gtk.Align.START })
  words.append(text)
  const engine = new Gtk.Label({ label: "Deepgram" })
  const time = new Gtk.Label({ cssClasses: ["river-time"], xalign: 1 })
  const card = new Gtk.Box({ cssClasses: ["river-pill"] })
  for (const w of [icon, voice, words, engine, time]) card.append(w)
  const rise = new Motion()
  rise.append(card)

  const win = new Astal.Window({
    application: app,
    name: "river",
    namespace: "river",
    cssClasses: ["River"],
    layer: Astal.Layer.OVERLAY,
    exclusivity: Astal.Exclusivity.IGNORE,
    keymode: Astal.Keymode.NONE,
    visible: false,
    child: rise,
  })
  // clicks go through. GTK loses the region when the size changes
  const passClicks = () => {
    win.get_surface()?.set_input_region(new cairo.Region())
    card.queue_draw()
  }
  win.connect("realize", () => win.get_surface()?.connect("layout", passClicks))
  win.connect("map", passClicks)

  // the first one would come 0.15 s late: its styles, fonts and surface are made now, when the shell has settled
  timeout(WARM, () => {
    if (shown) return
    draw({ kind: "listen", time: "", backup: false })
    win.realize()
    card.measure(Gtk.Orientation.HORIZONTAL, -1)
  })

  // ---- what it shows
  function draw(v: View) {
    const note = v.kind === "note", late = v.kind === "wait" && v.late
    const said = note ? v.text : late ? "Finishing" : ""
    const css = ["river-pill", note && "note", note && v.alert && "alert", v.kind === "wait" && "waiting"]
    card.set_css_classes(css.filter((c) => typeof c === "string"))
    card.spacing = note ? 8 : 10
    icon.visible = note
    if (note) icon.label = v.icon
    voice.visible = !note && !late
    words.visible = said !== ""
    // both halves of a note grow alike, so a short one sits in the middle
    words.hexpand = note || late
    if (said && said !== text.label) {
      text.label = said
      if (win.visible) words.animate(ENTER.swap)
    }
    if (!said) text.label = ""
    engine.visible = !note && v.backup
    time.visible = v.kind === "listen" && v.time !== ""
    if (v.kind === "listen") time.label = v.time
    // the river runs only while there is something to see in it
    const runs = v.kind === "listen"
    if (runs && !tick)
      tick = voice.add_tick_callback(() => {
        if (levels.some((l) => l > 0.001)) voice.queue_draw()
        return GLib.SOURCE_CONTINUE
      })
    else if (!runs && tick) {
      voice.remove_tick_callback(tick)
      tick = 0
    }
  }

  // ---- where it is
  function things(): Thing[] {
    const out = shellThings()
    if (!where) return out
    out.push(...writing(size(), box(where.win), box(where.caret)))
    out.push({ kind: "pointer", x: where.pointer[0], y: where.pointer[1], w: 1, h: 1 })
    return out
  }
  const size = () => {
    if (where) return { w: where.screen[0], h: where.screen[1] }
    const g = app.get_monitors()[0].get_geometry()
    return { w: g.width, h: g.height }
  }
  const choose = (from: Spot | null) => {
    const [, width] = card.measure(Gtk.Orientation.HORIZONTAL, -1)
    return place(from, now() - since, spots(size(), width, dockInset.get()), things())
  }
  function put(s: Spot) {
    const edge = SIZE.edge - RISE
    win.anchor = ANCHOR[s]
    win.marginTop = s.startsWith("top") ? SIZE.bar + edge : 0
    win.marginBottom = s.startsWith("bottom") ? dockInset.get() + edge : 0
    win.marginLeft = s.endsWith("left") ? edge : 0
    win.marginRight = s.endsWith("right") ? edge : 0
  }
  function arrive() {
    spot = choose(null)
    since = now()
    put(spot)
    rise.animate({ ...ENTER.rise, from: { y: spot.startsWith("top") ? -RISE : RISE } })
    win.visible = true
  }
  /** it leaves one place and appears in the next: Hyprland fades it out where it was, and in where it goes */
  function follow() {
    if (!spot || moving) return
    if (choose(spot) === spot) return
    win.visible = false
    moving = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.exit, () => {
      moving = 0
      arrive()
      return GLib.SOURCE_REMOVE
    })
  }
  dockInset.subscribe(() => spot && !moving && put(spot))

  function refresh() {
    const v = view(state, now())
    if (v) {
      draw(v)
      if (!shown) {
        shown = v
        arrive()
        looking = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LOOK, () => {
          refresh()
          if (shown) follow()
          return shown ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
        })
      }
      shown = v
    } else if (shown) {
      shown = spot = null
      if (moving) GLib.source_remove(moving)
      if (tick) voice.remove_tick_callback(tick)
      moving = tick = 0
      win.visible = false
    }
  }

  listenToRiver(
    (m) => {
      if (m.t === "level") {
        levels.push(ear.push(m.db))
        if (levels.length > history(600)) levels.shift()
        heardAt = now()
        return
      }
      if (m.t === "place") return void (where = m)
      if (m.t === "start") {
        ear = meter(ear.floor)
        levels = []
      }
      state = step(state, m, now())
      // "start" clears what was there; what to show comes right behind it
      if (m.t !== "start") refresh()
    },
    () => {
      state = { ...state, now: null }
      refresh()
    },
  )
}
