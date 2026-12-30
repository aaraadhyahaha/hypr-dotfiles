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
import { animationsOn, EASE, ENTER, LEAVE, Motion, MOTION } from "../common/motion"
import { canvas, ink, point, type Paint } from "../desktop/widgets/draw"
import { dockInset } from "../dock/visibility"
import { Morph } from "./Morph"
import { box, history, IDLE, meter, PIECE, place, river, SIZE, spots, step, view, widths, writing } from "./riverModel"
import type { Box, Message, Spot, State, Thing, View } from "./riverModel"

// River's pill (river.pill): that it listens, how loud, and what went wrong. The words themselves appear at the cursor.
// It never takes focus or clicks. What to show and where is decided in riverModel.ts.

const LOOK = 150 // ms between two looks at what is in the way
const WARM = 2000 // ms after the start
const RISE = 8 // px, $river-rise: the room around the pill in which it arrives
const PAD = 15 // px, the pill's padding, as in _river.scss
const ROOM = 480 // px, the window: it never resizes for anything River says
const UNFURL = MOTION.enter * 0.8 // ms, it opens from a bead at the key
const BEAD = 34 - 2 * PAD // px inside it when it is as wide as it is high
// words come up as the glass opens for them, not before: a slow start, unlike ENTER.swap
const WORDS = { from: { opacity: 0 }, duration: MOTION.base, ease: EASE.standard }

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
  let placed: Spot | null = null // where the window last was
  let leaving: ReturnType<typeof timeout> | null = null // closing, not hidden yet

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

  const voice = canvas("river-voice", paint, { contentHeight: 24, vexpand: false, valign: Gtk.Align.CENTER })
  const icon = new Gtk.Label({ cssClasses: ["icon", "fill"], hexpand: true, halign: Gtk.Align.END })
  const text = new Gtk.Label()
  const engine = new Gtk.Label({ label: "Deepgram" })
  const time = new Gtk.Label({ cssClasses: ["river-time"], xalign: 1 })
  // those that turn up beside the river fade in while the glass makes room
  const spare = new Motion()
  spare.append(engine)
  const timer = new Motion()
  timer.append(time)
  const row = new Gtk.Box()
  for (const w of [icon, voice, text, spare, timer]) row.append(w)
  const body = new Motion()
  body.append(row)
  const card = new Morph()
  card.hold(body)
  const rise = new Motion({ halign: Gtk.Align.CENTER })
  rise.append(card)
  const room = new Gtk.Box({ widthRequest: ROOM })
  rise.hexpand = true
  room.append(rise)

  const win = new Astal.Window({
    application: app,
    name: "river",
    namespace: "river",
    cssClasses: ["River"],
    layer: Astal.Layer.OVERLAY,
    exclusivity: Astal.Exclusivity.IGNORE,
    keymode: Astal.Keymode.NONE,
    visible: false,
    child: room,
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
    room.measure(Gtk.Orientation.HORIZONTAL, -1)
  })

  // ---- what it shows
  let wide = 0 // the width its content asks for
  function classes(v: View) {
    const css = ["river-pill", v.kind === "note" && "note", v.kind === "note" && v.alert && "alert"]
    css.push(v.kind === "wait" && "waiting", flash !== null && "pressed")
    card.set_css_classes(css.filter((c) => typeof c === "string"))
  }
  function draw(v: View) {
    const note = v.kind === "note", word = v.kind === "wait" ? v.text : ""
    const said = note ? v.text : word
    classes(v)
    row.spacing = note ? 8 : 10
    icon.visible = note
    if (note) icon.label = v.icon
    voice.visible = !note && !word
    text.visible = said !== ""
    // both halves of a note grow alike, so a short one sits in the middle; a word alone sits there by itself
    text.hexpand = note || word !== ""
    text.halign = note ? Gtk.Align.START : Gtk.Align.CENTER
    if (said !== text.label) {
      text.label = said
      if (said && win.visible) body.animate(WORDS)
    }
    const other = !note && v.backup && (v.kind === "listen" || word !== "")
    if (other && !spare.visible && win.visible) spare.animate(ENTER.swap)
    spare.visible = other
    const timed = v.kind === "listen" && v.time !== ""
    if (timed && !timer.visible && win.visible) timer.animate(ENTER.swap)
    timer.visible = timed
    if (v.kind === "listen") time.label = v.time
    const { river: stream, least } = widths(v)
    wide = Math.max(least, row.measure(Gtk.Orientation.HORIZONTAL, -1)[1] + stream)
    // the river runs while there is something to see in it
    if (v.kind !== "note" && !word) run()
    else halt()
  }
  const run = () => {
    tick ||= voice.add_tick_callback(() => {
      // after the key no more audio comes: what was said flows on and out
      if (shown?.kind === "wait")
        while (now() - heardAt > 2 * PIECE && levels.some((l) => l > 0.001)) {
          levels.push(0)
          levels.shift()
          heardAt += PIECE
        }
      if (levels.some((l) => l > 0.001)) voice.queue_draw()
      return GLib.SOURCE_CONTINUE
    })
  }
  const halt = () => {
    if (tick) voice.remove_tick_callback(tick)
    tick = 0
  }

  // the key is answered in the first frame: the rim lights up and dies down
  let flash: ReturnType<typeof timeout> | null = null
  function press() {
    flash?.cancel()
    flash = animationsOn()
      ? timeout(MOTION.fast, () => {
          flash = null
          card.remove_css_class("pressed")
        })
      : null
    if (flash) card.add_css_class("pressed")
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
    const width = wide + 2 * (PAD + RISE)
    return place(from, now() - since, spots(size(), width, dockInset.get()), things())
  }
  function put(s: Spot) {
    const edge = SIZE.edge - RISE
    win.anchor = ANCHOR[s]
    win.marginTop = s.startsWith("top") ? SIZE.bar + edge : 0
    win.marginBottom = s.startsWith("bottom") ? dockInset.get() + edge : 0
    win.marginLeft = s.endsWith("left") ? edge : 0
    win.marginRight = s.endsWith("right") ? edge : 0
    // the window is wider than the pill: it keeps to the side it was sent to
    rise.halign = s.endsWith("left") ? Gtk.Align.START : s.endsWith("right") ? Gtk.Align.END : Gtk.Align.CENTER
  }
  /** `opening`: at a key, not on the way to another place */
  function arrive(opening: boolean) {
    const next = choose(null)
    // still on screen from the last one: moving its window would make it travel
    if (win.visible && placed !== next) win.visible = false
    spot = placed = next
    since = now()
    put(spot)
    const up = spot.startsWith("top") ? -1 : 1
    if (!win.visible) {
      // words open from most of their width: from a bead they would show cut off
      const words = shown !== null && widths(shown).river === 0
      card.jump(!opening ? wide : words ? wide * 0.75 : BEAD)
      body.set({})
      rise.animate({ ...ENTER.rise, from: { y: up * RISE } })
      win.visible = true
    } else rise.animate({ duration: MOTION.base, ease: EASE.out })
    card.glide(wide, UNFURL, EASE.pop)
  }
  /** it leaves one place and appears in the next: Hyprland fades it out where it was, and in where it goes */
  function follow() {
    if (!spot || moving) return
    if (choose(spot) === spot) return
    win.visible = false
    moving = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.exit, () => {
      moving = 0
      arrive(false)
      return GLib.SOURCE_REMOVE
    })
  }
  dockInset.subscribe(() => spot && !moving && put(spot))

  /** it closes back into a bead (a note sinks, its words would be crushed), then Hyprland fades what is left */
  function leave(was: View) {
    if (looking) GLib.source_remove(looking)
    if (moving) GLib.source_remove(moving)
    looking = moving = 0
    halt()
    const up = spot?.startsWith("top") ? -1 : 1
    spot = null
    if (!win.visible || !animationsOn()) return void (win.visible = false)
    if (was.kind !== "note") {
      // not on EASE.out: that does it in two frames, and it reads as a cut
      card.glide(BEAD, MOTION.base, EASE.standard)
      body.animate({ to: { opacity: 0 }, duration: MOTION.base, ease: EASE.standard })
    }
    rise.animate({ ...LEAVE.sink, to: { ...LEAVE.sink.to, y: up * LEAVE.sink.to.y } })
    leaving = timeout(MOTION.base, () => {
      leaving = null
      win.visible = false
    })
  }

  function refresh() {
    const v = view(state, now(), ear.voiced)
    if (v) {
      const fresh = !shown
      // one more before the last has left
      if (leaving) {
        leaving.cancel()
        leaving = null
        body.animate({ to: {}, duration: MOTION.fast, ease: EASE.out })
      }
      shown = v
      draw(v)
      if (fresh) {
        arrive(true)
        looking = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LOOK, () => {
          refresh()
          if (shown) follow()
          return shown ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
        })
      } else card.glide(wide, MOTION.base, EASE.out)
    } else if (shown) {
      const was = shown
      shown = null
      leave(was)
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
        press()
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
