import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { timeout } from "ags/time"
import cairo from "cairo"
import GLib from "gi://GLib"
import AstalHyprland from "gi://AstalHyprland"
import { listenToRiver } from "../../service/river"
import { openPopovers } from "../common/bloom"
import { animationsOn, MOTION } from "../common/motion"
import { canvas } from "../desktop/widgets/draw"
import { dockInset } from "../dock/visibility"
import { breadth, Meander, QUIET, type At, type Reason } from "./meanderModel"
import { box, IDLE, meter, parting, place, SIZE, spots, step, view, writing } from "./riverModel"
import type { Box, Message, Spot, State, Thing, View } from "./riverModel"
import { water } from "./Water"

// River's pill (river.pill): that it listens, how loud, and what went wrong. The words themselves appear at the cursor.
// It never takes focus or clicks. What to show and where is decided in riverModel.ts, how it moves in meanderModel.ts.

const LOOK = 150 // ms between two looks at what is in the way
const WARM = 2000 // ms after the start
const ROOM = 480 // px, the window: it never resizes, and the last drop flies beyond the river
const SPILL = 16 // px of window above and below the river's box, for the banks at full voice
const TALL = SIZE.h + 2 * SPILL
const DRIFT = 1000 / 30 // ms between two frames in silence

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
  let before: State = IDLE // the state until the last message
  let shown: View | null = null
  let spot: Spot | null = null // null once it leaves
  let placed: Spot | null = null // where the window last was
  let since = 0
  let where: Extract<Message, { t: "place" }> | null = null
  let looking = 0 // the timer while the pill is up
  let moving = 0 // the pause between two places
  let ear = meter()
  let pressed = false // the key, until there is something to show for it
  let last = 0 // when the river was last moved, in the frame clock's microseconds
  let tick = 0
  let nap = 0 // until the next frame but one

  const symbol = new Gtk.Label({ cssClasses: ["icon", "fill"], visible: false })
  const area = canvas("river-water", (s) => {
    const scene = river.scene(at())
    if (scene) paint(s, scene)
  }, { contentWidth: ROOM, contentHeight: TALL, hexpand: false, vexpand: false })
  const { paint, measure } = water(area, symbol)
  const river = new Meander(measure, () => !animationsOn())
  const room = new Gtk.Box()
  room.append(area)
  room.append(symbol)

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
    area.queue_draw()
  }
  win.connect("realize", () => win.get_surface()?.connect("layout", passClicks))
  win.connect("map", passClicks)

  // the first one would come late: its styles, fonts and surface are made now, when the shell has settled
  timeout(WARM, () => {
    if (shown) return
    win.realize()
    room.measure(Gtk.Orientation.HORIZONTAL, -1)
  })

  // ---- its clock: every frame while something moves, 30 a second in silence, none for a note that is being read
  function frame(_w: Gtk.Widget, clock: Gdk.FrameClock) {
    const t = clock.get_frame_time()
    river.step(last ? Math.min(64, (t - last) / 1000) : 0)
    last = t
    area.queue_draw()
    const pace = river.pace
    if (pace === "full") return GLib.SOURCE_CONTINUE
    tick = 0
    if (pace === "half")
      // from this frame's own time: after a pause GTK draws at once, not at the screen's next refresh
      nap = GLib.timeout_add(GLib.PRIORITY_DEFAULT, Math.max(1, Math.round(t / 1000 + DRIFT - now())), () => {
        nap = 0
        run()
        return GLib.SOURCE_REMOVE
      })
    else last = 0
    if (!river.visible) win.visible = false
    return GLib.SOURCE_REMOVE
  }
  function run() {
    if (nap) GLib.source_remove(nap)
    nap = 0
    tick ||= area.add_tick_callback(frame)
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
    const width = shown ? breadth(shown, measure) : 0
    return place(from, now() - since, spots(size(), width, dockInset.get()), things())
  }
  /** the river's place in its window: the middle, or the side it was sent to */
  function at(): At {
    const y = SPILL + SIZE.h
    if (placed?.endsWith("left")) return { x: SIZE.edge, y, align: "left" }
    if (placed?.endsWith("right")) return { x: ROOM - SIZE.edge, y, align: "right" }
    return { x: ROOM / 2, y, align: "center" }
  }
  function put(s: Spot) {
    placed = s
    win.anchor = ANCHOR[s]
    win.marginTop = s.startsWith("top") ? SIZE.bar + SIZE.edge - SPILL : 0
    win.marginBottom = s.startsWith("bottom") ? dockInset.get() + SIZE.edge - SPILL : 0
  }
  /** at a key, or for a note */
  function arrive() {
    const next = choose(null)
    // still leaving another place: it would jump across the screen with what is left of it
    if (win.visible && placed !== next) river.vanish()
    since = now()
    put((spot = next))
  }
  /** it fades out in one place and in at the next */
  function follow() {
    if (!spot || moving || choose(spot) === spot) return
    river.veiled(true)
    run()
    moving = GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.exit, () => {
      moving = 0
      since = now()
      put((spot = choose(null)))
      river.veiled(false)
      run()
      return GLib.SOURCE_REMOVE
    })
  }
  dockInset.subscribe(() => spot && !moving && put(spot))

  /** the river does its own leaving; the window goes when it has (`frame`) */
  function leave(reason: Reason) {
    if (looking) GLib.source_remove(looking)
    if (moving) GLib.source_remove(moving)
    looking = moving = 0
    spot = null
    river.leave(reason)
    run()
  }

  function refresh(why?: Reason) {
    const v = view(state, now(), ear.voiced)
    if (v) {
      const fresh = !shown
      shown = v
      if (fresh) arrive()
      if (pressed) river.press()
      pressed = false
      river.show(v)
      win.visible = true
      if (v.kind !== "listen" || river.pace !== "half") run()
      if (fresh)
        looking = GLib.timeout_add(GLib.PRIORITY_DEFAULT, LOOK, () => {
          refresh()
          if (shown) follow()
          return shown ? GLib.SOURCE_CONTINUE : GLib.SOURCE_REMOVE
        })
    } else if (shown) {
      const was = shown
      shown = null
      leave(why ?? parting(was, before, state))
    }
  }

  listenToRiver(
    (m) => {
      if (m.t === "level") {
        const level = ear.push(m.db)
        river.level(level)
        if (level > QUIET && nap) run() // a voice isn't kept waiting
        return
      }
      if (m.t === "place") return void (where = m)
      if (m.t === "start") {
        ear = meter(ear.floor)
        pressed = true
      }
      before = state
      state = step(state, m, now())
      // "start" clears what was there; what to show comes right behind it
      if (m.t !== "start") refresh()
    },
    () => {
      state = { ...state, now: null }
      refresh("note")
    },
  )
}
