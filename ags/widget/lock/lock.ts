import GLib from "gi://GLib"
import Gio from "gi://Gio"
import GObject from "gi://GObject"
import Gdk from "gi://Gdk?version=4.0"
import Gsk from "gi://Gsk?version=4.0"
import Gtk from "gi://Gtk?version=4.0"
import Graphene from "gi://Graphene"
import Pango from "gi://Pango"
import LayerShell from "gi://Gtk4LayerShell"
import SessionLock from "gi://Gtk4SessionLock"
import cairo from "cairo"
import System from "system"
import { columnMeans, GLW_HEADER, parseGlwHeader, type Rgb, SAFE_ALPHA, shadeAlpha } from "../bar/menubar/shadeModel.ts"
import { bezier } from "../common/bezier.ts"
import { CURVES, DURATIONS, LOCK } from "../common/motionTokens.ts"
import { type Box, clockPose, MARK, markBox, openingBox, type Size, verdict } from "./lockModel.ts"

// The lock screen (lock.screen): a program of its own, so nothing that happens to the shell touches it.
// native/lock/rebuild.sh bundles and installs it; native/lock/tacet-lock starts it.
//
// It exits with 0 only after the right password. Any other end leaves the session locked, and tacet-lock
// hands it to hyprlock: so when something here can't go on, `giveUp` is the safe answer.
//
// The clock's flight to the bar plays after the unlock, on a layer that lets clicks through: the desktop
// is never shown while the session is locked, and it can be used from the first frame.

const PREVIEW = ARGV.includes("--preview") // on a layer: nothing is locked
const STARTUP = ARGV.includes("--startup") // begins with the mark on black
const TRACE = !!GLib.getenv("TACET_TRACE") // prints the ms between frames
const LIB = GLib.path_get_dirname(System.programPath ?? "")
const HOME = GLib.get_home_dir()
const MIN_DIM = 0.3
const START_MAX = 3000 // ms to be locked in
const CHECK_NOTE = 400 // ms before "Checking…" shows
const PAINT_MAX = 250 // ms to wait for the first frame of the flight's layer

const travel = bezier(...LOCK.travel)
const opening = bezier(...LOCK.opening)
const standard = bezier(...CURVES.standard)
const still = !new Gio.Settings({ schemaId: "org.gnome.desktop.interface" }).get_boolean("enable-animations")
const loop = GLib.MainLoop.new(null, false)
let status = 0

function finish(code: number) {
  status = code
  loop.quit()
}
function giveUp(why: unknown) {
  console.error("tacet-lock:", why)
  finish(1)
}
// GJS only logs what a callback throws, which would leave a dead lock screen up
const safe = <A extends unknown[]>(fn: (...a: A) => void) => (...a: A) => {
  try {
    fn(...a)
  } catch (e) {
    giveUp(e)
  }
}
const sleep = (ms: number) =>
  new Promise<void>((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)))

// ── the wallpaper

type Wall = { texture: Gdk.Texture | null; dim: number; exact: boolean }

const modified = (path: string) => {
  try {
    return Gio.File.new_for_path(path).query_info("time::modified", 0, null).get_attribute_uint64("time::modified")
  } catch {
    return 0
  }
}

function wallpaper(output: string | null): Wall {
  const last = `${HOME}/.cache/last_wall`
  // what awww shows, pixel for pixel (bar.glass writes it); older than the last change: not this wallpaper's
  const glw = `${GLib.get_user_cache_dir()}/ags-glass/${output}.glw`
  try {
    if (modified(glw) && modified(glw) >= modified(last)) {
      const all = GLib.MappedFile.new(glw, false).get_bytes()
      const head = parseGlwHeader(GLib.Bytes.new_from_bytes(all, 0, GLW_HEADER).toArray())
      if (head && all.get_size() >= GLW_HEADER + head.width * head.height * 4) {
        const { width, height } = head
        const pixels = GLib.Bytes.new_from_bytes(all, GLW_HEADER, width * height * 4)
        const behind: Rgb[] = [] // the clock and the date
        for (let y = 0.2; y < 0.52; y += 0.04) {
          const row = GLib.Bytes.new_from_bytes(pixels, Math.floor(height * y) * width * 4, width * 4).toArray()
          behind.push(...columnMeans(row, width, 1, 12).slice(3, 9))
        }
        const texture = Gdk.MemoryTexture.new(width, height, Gdk.MemoryFormat.R8G8B8A8_PREMULTIPLIED, pixels, width * 4)
        return { texture, dim: Math.max(MIN_DIM, shadeAlpha(behind)), exact: true }
      }
    }
  } catch (e) {
    console.warn("tacet-lock: wallpaper cache:", e)
  }
  try {
    const [, text] = GLib.file_get_contents(last)
    return { texture: Gdk.Texture.new_from_filename(new TextDecoder().decode(text).trim()), dim: SAFE_ALPHA, exact: false }
  } catch {
    return { texture: null, dim: 0, exact: false } // black
  }
}

// ── what is drawn: the wallpaper and the clock

const now = (format: string) => GLib.DateTime.new_now_local().format(format) ?? ""
const white = (alpha: number) => new Gdk.RGBA({ red: 1, green: 1, blue: 1, alpha })
const black = (alpha: number) => new Gdk.RGBA({ red: 0, green: 0, blue: 0, alpha })
const box = (x: number, y: number, w: number, h: number) => new Graphene.Rect().init(x, y, w, h)

type Face = { layout: Pango.Layout; path: Gsk.Path; size: Size; middle: number } // middle: the digits', from the layout's top

class Scene extends Gtk.Widget {
  static {
    GObject.registerClass({ GTypeName: "TacetLockScene" }, this)
  }
  wall!: Wall
  t = 0 // the clock's way to the bar
  cover = 1 // the wallpaper's opacity
  clock = 1 // the clock's
  start: { mark: number; wall: number; open: number } | null = null // the startup scene: two opacities and openingBox's t
  painted?: () => void
  private key = ""
  private faces?: { serif: Face; plain: Face }

  static make(wall: Wall) {
    const s = new Scene({ hexpand: true, vexpand: true })
    s.wall = wall
    return s
  }

  private face(font: string, px: number, text: string): Face {
    const layout = this.create_pango_layout("0")
    const desc = Pango.FontDescription.from_string(font)
    desc.set_absolute_size(px * Pango.SCALE)
    layout.set_font_description(desc)
    const attrs = Pango.AttrList.new()
    attrs.insert(Pango.attr_font_features_new("lnum=1, tnum=1"))
    layout.set_attributes(attrs)
    const h = layout.get_extents()[0]!.height / Pango.SCALE
    layout.set_text(text, -1)
    const w = layout.get_extents()[1]!.width / Pango.SCALE
    const path = Gsk.PathBuilder.new()
    path.add_layout(layout)
    return { layout, path: path.to_path(), size: { w, h }, middle: layout.get_baseline() / Pango.SCALE - h / 2 }
  }

  /** redraws if the minute has turned */
  tick() {
    if (this.key && !this.key.startsWith(now("%H:%M"))) this.queue_draw()
  }

  vfunc_snapshot(s: Gtk.Snapshot) {
    const w = this.get_width(), h = this.get_height()
    if (!w || !h) return
    const rect = (b: Box) => box(b.x, b.y, b.w, b.h)
    if (this.start) {
      const { mark, wall, open } = this.start
      s.append_color(black(1), box(0, 0, w, h))
      for (const part of [...MARK.bars, MARK.block]) s.append_color(white(mark), rect(markBox(part, { w, h })))
      s.push_clip(rect(openingBox(open, { w, h })))
      s.push_opacity(wall)
    }
    if (this.cover > 0) {
      s.push_opacity(this.cover)
      s.append_color(black(1), box(0, 0, w, h))
      const { texture, dim, exact } = this.wall
      if (texture) {
        const [tw, th] = [texture.get_width(), texture.get_height()]
        const k = Math.max(w / tw, h / th)
        const at = exact ? box(0, 0, w, h) : box((w - tw * k) / 2, (h - th * k) / 2, tw * k, th * k)
        s.push_clip(box(0, 0, w, h))
        s.append_scaled_texture(texture, exact ? Gsk.ScalingFilter.LINEAR : Gsk.ScalingFilter.TRILINEAR, at)
        s.pop()
        s.append_color(black(dim), box(0, 0, w, h))
      }
      s.pop()
    }
    if (this.start) {
      s.pop()
      s.pop()
    }
    const text = now("%H:%M"), key = `${text} ${h}`
    if (key !== this.key || !this.faces) {
      this.key = key
      this.faces = {
        serif: this.face("Tacet Serif Display", Math.round((h * 200) / 864), text),
        plain: this.face("SF Pro Text Medium", 13, text), // as the bar's (_menubar.scss)
      }
    }
    const { serif, plain } = this.faces
    const p = clockPose(this.t, { w, h }, serif.size, plain.size)
    for (const [f, alpha] of [[serif, p.serif], [plain, p.plain]] as const) {
      if (alpha * this.clock <= 0) continue
      s.save()
      s.translate(new Graphene.Point({ x: p.x, y: p.y }))
      s.scale(p.w / f.size.w, p.h / f.size.h)
      s.translate(new Graphene.Point({ x: -f.size.w / 2, y: -f.middle }))
      // the bar's own text where it lands. On the way the shapes: text is fitted to the pixels at each size, which
      // makes shrinking digits shiver
      if (this.t === 1) s.append_layout(f.layout, white(alpha * this.clock))
      else s.append_fill(f.path, Gsk.FillRule.WINDING, white(alpha * this.clock))
      s.restore()
    }
    const painted = this.painted
    this.painted = undefined
    painted?.()
  }
}

/** calls `draw` with 0…1 on each frame of `w`; at once when animations are off */
const animate = (w: Gtk.Widget, ms: number, draw: (t: number) => void) =>
  new Promise<void>((done) => {
    const frames: number[] = []
    if (still) {
      draw(1)
      return done()
    }
    let start = 0
    w.add_tick_callback((_, clock) => {
      const t = clock.get_frame_time() / 1000
      start ||= t
      const p = Math.min(1, (t - start) / ms)
      if (TRACE) frames.push(Math.round(GLib.get_monotonic_time() / 100) / 10)
      draw(p)
      if (p < 1) return GLib.SOURCE_CONTINUE
      if (TRACE) printerr(`TRACE ${ms}ms:`, frames.slice(1).map((f, i) => Math.round(f - frames[i])).join(" "))
      done()
      return GLib.SOURCE_REMOVE
    })
  })

// ── the lock screen, one window per monitor

const CSS = `
window.tacet-lock { background: black; color: white; }
window.tacet-unlock { background: transparent; }
.tacet-lock .date { font: 500 24px "Tacet Serif", serif; font-feature-settings: "lnum"; }
.tacet-lock entry {
  font: 500 15px "SF Pro Text", sans-serif; color: white; caret-color: white; background: rgba(18, 18, 20, 0.62);
  min-width: 280px; min-height: 42px; padding: 0 12px; border: none; border-radius: 10px; box-shadow: none;
  outline: 1.5px solid rgba(255, 255, 255, 0.55); outline-offset: 0;
}
.tacet-lock entry placeholder { color: rgba(255, 255, 255, 0.72); opacity: 1; }
.tacet-lock .note { font: 400 13px "SF Pro Text", sans-serif; }
`

type View = { win: Gtk.Window; monitor: Gdk.Monitor; scene: Scene; date: Gtk.Label; entry: Gtk.PasswordEntry; note: Gtk.Label; rest: Gtk.Widget[]; flight?: Flight }
type Flight = { scene: Scene; win: Gtk.Window }
const views = new Set<View>()
let checking = false
let opened = false

const say = (text: string) => views.forEach((v) => v.note.set_label(text))

function view(monitor: Gdk.Monitor): View {
  const scene = Scene.make(wallpaper(monitor.get_connector()))
  const place = <W extends Gtk.Widget>(w: W) => {
    w.set_halign(Gtk.Align.CENTER)
    w.set_valign(Gtk.Align.START)
    return w
  }
  const date = place(new Gtk.Label({ cssClasses: ["date"], label: now("%A %-d %B") }))
  const entry = place(new Gtk.PasswordEntry({ placeholderText: "Password" }))
  entry.set_alignment(0.5)
  const note = place(new Gtk.Label({ cssClasses: ["note"], wrap: true, maxWidthChars: 48, justify: Gtk.Justification.CENTER }))
  // a monitor that was just plugged in has no size yet
  const arrange = () => {
    const y = (n: number) => Math.round((monitor.get_geometry().height * n) / 864) // the prototype's screen was 864 tall
    date.set_margin_top(y(400))
    entry.set_margin_top(y(640))
    note.set_margin_top(y(640) + 54)
  }
  arrange()
  const sized = monitor.connect("notify::geometry", arrange)
  const all = new Gtk.Overlay({ child: scene })
  const rest = [date, entry, note]
  rest.forEach((w) => all.add_overlay(w))
  const win = new Gtk.Window({ child: all, cssClasses: ["tacet-lock"], decorated: false })
  win.set_cursor_from_name("none")
  const v = { win, monitor, scene, date, entry, note, rest }

  entry.connect("activate", safe(() => check(entry)))
  entry.connect("changed", safe(() => entry.get_text() && !checking && say("")))
  const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  keys.connect("key-pressed", (_, key) => {
    if (key !== Gdk.KEY_Escape) return false
    if (PREVIEW && !entry.get_text()) finish(0)
    entry.set_text("")
    return true
  })
  win.add_controller(keys)
  win.connect("map", () => entry.grab_focus())
  win.connect("destroy", () => {
    monitor.disconnect(sized)
    views.delete(v)
  })
  views.add(v)
  return v
}

/** the mark on black; its block turns into the wallpaper and grows; the clock is there before it is done */
async function startup(scene: Scene) {
  const show = (change: () => void) => (change(), scene.queue_draw())
  const at = scene.start!
  await animate(scene, LOCK.mark, (t) => show(() => (at.mark = standard(t))))
  await sleep(still ? 0 : LOCK.hold)
  await animate(scene, DURATIONS.base, (t) => show(() => (at.wall = standard(t))))
  const grown = animate(scene, LOCK.open, (t) => show(() => (at.open = opening(t))))
  await sleep(still ? 0 : LOCK.open * 0.55)
  await Promise.all([grown, animate(scene, DURATIONS.enter, (t) => show(() => (scene.clock = standard(t))))])
  show(() => (scene.start = null))
}

function arrive(v: View) {
  v.scene.t = STARTUP ? 0 : 1
  if (STARTUP) {
    v.scene.start = { mark: 0, wall: 0, open: 0 }
    v.scene.clock = 0
  }
  v.rest.forEach((w) => w.set_opacity(0)) // hidden to the eye only: typing works from the first frame
  v.scene.painted = () => {
    const arriving = STARTUP ? startup(v.scene) : animate(v.scene, LOCK.lock, (t) => {
      v.scene.t = 1 - travel(t)
      v.scene.queue_draw()
    })
    arriving
      .then(() => animate(v.scene, DURATIONS.base, (t) => v.rest.forEach((w) => w.set_opacity(standard(t)))))
      .catch(giveUp)
  }
}

// ── the password

// what is started from here must not load layer-shell too
const launcher = Gio.SubprocessLauncher.new(Gio.SubprocessFlags.STDIN_PIPE | Gio.SubprocessFlags.STDOUT_PIPE | Gio.SubprocessFlags.STDERR_SILENCE)
launcher.unsetenv("LD_PRELOAD")

const run = (argv: string[], input: string | null) =>
  new Promise<{ status: number; out: string }>((done, fail) => {
    const p = launcher.spawnv(argv)
    p.communicate_utf8_async(input, null, (_, res) => {
      try {
        const [, out] = p.communicate_utf8_finish(res)
        done({ status: p.get_if_exited() ? p.get_exit_status() : -1, out: out ?? "" })
      } catch (e) {
        fail(e as Error)
      }
    })
  })

function check(entry: Gtk.PasswordEntry) {
  const password = entry.get_text()
  if (!password || checking || opened) return
  checking = true
  entry.set_text("") // what is typed from here on is the next try
  say("")
  const noteAt = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CHECK_NOTE, () => (say("Checking…"), GLib.SOURCE_CONTINUE))
  run([`${LIB}/tacet-auth`], password)
    .finally(() => GLib.source_remove(noteAt))
    .then(({ status, out }) => {
      checking = false
      const v = verdict(status, out)
      if (v.kind === "wrong") say(v.text)
      else if (v.kind === "broken") giveUp(`tacet-auth ended with ${status}`)
      else {
        opened = true
        leave().catch((e) => {
          console.error("tacet-lock: the flight failed:", e)
          open()
          finish(0)
        })
      }
    })
    .catch(giveUp)
}

// ── opening

let session: SessionLock.Instance | null = null // made in start(): it needs a display

/** only ever reached through the right password */
function open() {
  if (!opened) return
  if (session?.is_locked()) session.unlock()
  for (const v of [...views]) if (PREVIEW) v.win.destroy()
  Gdk.Display.get_default()?.sync()
}

const barClock = (what: "hide" | "show") =>
  Promise.race([run(["ags", "request", "menubar", "clock", what], null).then((r) => r.out.trim() === "ok"), sleep(PAINT_MAX).then(() => false)])
    .catch(() => false)

function onLayer(win: Gtk.Window, monitor: Gdk.Monitor, keys: LayerShell.KeyboardMode) {
  LayerShell.init_for_window(win)
  LayerShell.set_namespace(win, "tacet-unlock")
  LayerShell.set_layer(win, LayerShell.Layer.OVERLAY)
  LayerShell.set_monitor(win, monitor)
  LayerShell.set_exclusive_zone(win, -1)
  LayerShell.set_keyboard_mode(win, keys)
  for (const e of [LayerShell.Edge.TOP, LayerShell.Edge.BOTTOM, LayerShell.Edge.LEFT, LayerShell.Edge.RIGHT]) LayerShell.set_anchor(win, e, true)
}

// The layer the clock flies on. Layer-shell makes no surface while the session is locked, so this one is made just
// before and waits under the lock screen, looking the same.
function flight(v: View): Flight {
  const scene = Scene.make(v.scene.wall)
  scene.t = v.scene.t
  scene.start = v.scene.start && { ...v.scene.start }
  scene.clock = v.scene.clock
  const win = new Gtk.Window({ child: scene, cssClasses: ["tacet-unlock"] })
  onLayer(win, v.monitor, LayerShell.KeyboardMode.NONE)
  win.connect("map", () => win.get_surface()?.set_input_region(new cairo.Region()))
  win.present()
  return { scene, win }
}

/** the flight's layer shows what the lock screen shows */
const match = ({ scene }: Flight) =>
  new Promise<void>((done) => {
    scene.t = 0
    scene.start = null
    scene.clock = 1
    scene.painted = done
    scene.queue_draw()
  })

async function leave() {
  // whatever happens to the animation, the session opens
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, PAINT_MAX * 2 + LOCK.unlock * 2, () => {
    open()
    barClock("show").finally(() => finish(0))
    return GLib.SOURCE_REMOVE
  })
  if (still) {
    open()
    return finish(0)
  }
  // a monitor plugged in while locked has none, and just opens
  const flights = [...views].flatMap((v) => v.flight ?? [])
  const [toBar] = await Promise.all([barClock("hide"), Promise.race([Promise.all(flights.map(match)), sleep(PAINT_MAX)])])
  await sleep(DURATIONS.fast / 3) // the frame just drawn reaches the screen's queue before the lock goes
  open()
  await Promise.all(flights.map(({ scene }) => animate(scene, LOCK.unlock, (t) => {
    scene.cover = 1 - standard(Math.min(1, t / 0.6))
    if (toBar) scene.t = travel(t)
    else scene.clock = scene.cover // no bar to land on
    scene.queue_draw()
  })))
  if (toBar) await barClock("show")
  finish(0)
}

// ── start

function start() {
  if (!GLib.file_test(`${LIB}/tacet-auth`, GLib.FileTest.IS_EXECUTABLE)) throw Error("no tacet-auth: no password could be checked")
  const css = new Gtk.CssProvider()
  css.load_from_string(CSS)
  Gtk.StyleContext.add_provider_for_display(Gdk.Display.get_default()!, css, Gtk.STYLE_PROVIDER_PRIORITY_USER + 1)

  GLib.timeout_add_seconds(GLib.PRIORITY_DEFAULT, 1, () => {
    for (const v of views) {
      v.scene.tick()
      const d = now("%A %-d %B")
      if (v.date.get_label() !== d) v.date.set_label(d)
    }
    return GLib.SOURCE_CONTINUE
  })

  if (PREVIEW) {
    const v = view(Gdk.Display.get_default()!.get_monitors().get_item(0) as Gdk.Monitor)
    arrive(v)
    if (!still) v.flight = flight(v)
    onLayer(v.win, v.monitor, LayerShell.KeyboardMode.EXCLUSIVE)
    return v.win.present()
  }
  if (!SessionLock.is_supported()) throw Error("the compositor has no session lock")
  session = new SessionLock.Instance()
  let locked = false
  session.connect("locked", () => (locked = true))
  session.connect("failed", () => giveUp("the compositor refused the lock"))
  const monitors = Gdk.Display.get_default()!.get_monitors()
  const first = new Map<Gdk.Monitor, View>()
  for (let i = 0; i < monitors.get_n_items(); i++) {
    const v = view(monitors.get_item(i) as Gdk.Monitor)
    arrive(v)
    if (!still) v.flight = flight(v)
    first.set(v.monitor, v)
  }
  session.connect("monitor", safe((_: unknown, monitor: Gdk.Monitor) => {
    const v = first.get(monitor) ?? view(monitor) // one plugged in later just shows the lock screen
    session!.assign_window_to_monitor(v.win, monitor)
  }))
  if (!session.lock()) throw Error("could not lock")
  GLib.timeout_add(GLib.PRIORITY_DEFAULT, START_MAX, () => {
    if (!locked) giveUp("not locked in time")
    return GLib.SOURCE_REMOVE
  })
}

GLib.set_prgname("tacet-lock")
try {
  Gtk.init()
  start()
  loop.run()
} catch (e) {
  giveUp(e)
}
System.exit(status)
