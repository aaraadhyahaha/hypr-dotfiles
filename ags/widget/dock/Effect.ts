import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GObject from "gi://GObject"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import cairo from "cairo"
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { config } from "./store.ts"
import { decode, rm, RUN, shoot } from "./capture.ts"
import { ask } from "./minimize.ts"
import {
  covered,
  devicePx,
  funnel,
  handover,
  opacityOf,
  opaqueCorner,
  ppmHeader,
  ROW,
  scaled,
  shallow,
  stripCount,
  type Seen,
} from "./genieModel.ts"
import { thumbRects } from "./minimizeModel.ts"
import { animationsOn, EASE, MOTION } from "../common/motion"
import type { DockController } from "./controller.ts"
import type { DockStrip } from "./DockStrip.ts"
import type { Visibility } from "./visibility.ts"
import type { Position, Rect } from "./types.ts"

// The genie and scale effects of minimize and restore: a click-through overlay that exists on screen
// only while one runs. service.ts says what goes where; this draws the way there. It may give up at any
// point, and the window is then moved just as without it: nothing here decides where a window ends up.

const MAX_STRIPS = 480 // what a frame affords
const WATCHDOG = 1000 // the overlay never outlives this
const COVER_LIMIT = 300 // the window waits no longer than this for the overlay
const REDRAW = 16 // a moved window's client gets a frame to draw its new size
const SETTLE = 150 // as minimize.ts: no_anim stays on until Hyprland has applied the change
const UNSEEN_LIMIT = 3000 // Hyprland shows the window again by itself if the shell is gone
const THUMB_RADIUS = 8 // the dock's thumbnail corners: `scale` ends with them
const DIR = `${RUN}/ags-dock-fx`

/** what an effect needs of one dock window (Dock.tsx) */
export type DockSite = {
  monitor: Gdk.Monitor
  position: Position
  controller: DockController
  strip: InstanceType<typeof DockStrip>
  vis: Visibility
}

export type EffectWindow = {
  address: string
  stableId: string
  key: string // the dock item it goes into or comes out of
  veil: boolean // that item is the window's own thumbnail: hidden while the effect draws it
}

const sites = new Set<DockSite>()
let running: Effect | null = null
let held: number | null = null // `dock debug effect <t>`

export function addDockSite(site: DockSite): () => void {
  sites.add(site)
  return () => {
    sites.delete(site)
    if (running?.site === site) running.cancel()
  }
}

// ---------- measurements (`dock stats`) ----------

const intervals: number[] = []
const costs: number[] = []
let late = 0
let runs = 0
let last: Record<string, number | string> = {}

const pct = (list: number[], p: number) => {
  if (!list.length) return 0
  const a = [...list].sort((x, y) => x - y)
  return +a[Math.min(a.length - 1, Math.floor(p * a.length))].toFixed(2)
}
const keep = (list: number[], v: number) => (list.push(v) > 600 ? list.shift() : undefined)
const now = () => GLib.get_monotonic_time() / 1000

export const effectStats = () => ({
  runs,
  frames: intervals.length,
  intervalMs: { p50: pct(intervals, 0.5), p99: pct(intervals, 0.99) },
  late,
  drawMs: { p50: pct(costs, 0.5), p99: pct(costs, 0.99) },
  last,
})

/** hold every effect at `t` (stills for the tests); null lets it finish */
export function holdEffect(t: number | null) {
  held = t
  running?.wake()
}

// ---------- the overlay ----------

// reused: GTK copies them on every call
const R = new Graphene.Rect()
const R2 = new Graphene.Rect()
const RR = new Gsk.RoundedRect()
const P = new Graphene.Point()

const View = GObject.registerClass(
  { GTypeName: "AgsDockEffect" },
  class View extends Gtk.Widget {
    declare paint: ((s: Gtk.Snapshot) => void) | null

    constructor() {
      super()
      this.paint = null
      this.set_hexpand(true)
      this.set_vexpand(true)
      this.set_can_target(false)
    }

    vfunc_snapshot(s: Gtk.Snapshot) {
      this.paint?.(s)
    }

    vfunc_size_allocate(w: number, h: number, baseline: number) {
      super.vfunc_size_allocate(w, h, baseline)
      passThrough(this.get_native() as unknown as Gtk.Native | null)
    }
  },
)

function passThrough(native: Gtk.Native | null) {
  native?.get_surface()?.set_input_region(new cairo.Region())
}

let overlay: { win: Astal.Window; view: InstanceType<typeof View> } | null = null

// one window, kept unmapped between effects: a new one costs a renderer
function overlayOn(monitor: Gdk.Monitor) {
  if (!overlay) {
    const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
    const win = new Astal.Window({
      name: "dock-fx",
      namespace: "dock-fx",
      layer: Astal.Layer.OVERLAY,
      anchor: TOP | BOTTOM | LEFT | RIGHT,
      exclusivity: Astal.Exclusivity.IGNORE,
      keymode: Astal.Keymode.NONE,
    })
    win.add_css_class("Dock")
    const view = new View()
    win.set_child(view)
    app.add_window(win)
    win.connect("map", () => {
      passThrough(win)
      view.queue_draw()
    })
    overlay = { win, view }
  }
  overlay.win.gdkmonitor = monitor
  overlay.win.visible = true
  return overlay
}

// ---------- what Hyprland knows ----------

type Client = {
  address: string
  at: [number, number]
  size: [number, number]
  floating: boolean
  pinned: boolean
  fullscreen: number
  mapped: boolean
  hidden: boolean
  focusHistoryID: number
  monitor: number
  workspace: { id: number; name: string }
}
type Monitor = {
  id: number
  name: string
  x: number
  y: number
  scale: number
  transform: number
  activeWorkspace: { id: number; name: string }
  specialWorkspace: { id: number }
}
type Query = {
  clients: Client[]
  monitors: Monitor[]
  radius: number
  opacity: (focused: boolean) => number
}

async function query(address: string): Promise<Query> {
  const win = `j/getprop address:${address}`
  const reply = await ask(
    "[[BATCH]]" +
      [
        "j/clients",
        "j/monitors",
        `${win} opacity`,
        `${win} opacity_override`,
        `${win} opacity_inactive`,
        `${win} opacity_inactive_override`,
        `${win} rounding`,
        "j/getoption decoration:active_opacity",
        "j/getoption decoration:inactive_opacity",
      ].join(" ; "),
  )
  const [clients, monitors, on, onOverride, off, offOverride, rounding, active, inactive] = reply
    .split(/\n\n\n+/)
    .filter((part) => part.trim())
    .map((part) => JSON.parse(part))
  return {
    clients,
    monitors,
    radius: rounding.rounding,
    opacity: (focused) =>
      focused
        ? opacityOf(on.opacity, onOverride.opacity_override, active.float)
        : opacityOf(off.opacity_inactive, offOverride.opacity_inactive_override, inactive.float),
  }
}

const seen = (c: Client): Seen => ({ address: c.address, at: c.at, size: c.size, floating: c.floating, focus: c.focusHistoryID })
const shownOn = (m: Monitor) => m.specialWorkspace.id || m.activeWorkspace.id
const siteOn = (m: Monitor) => [...sites].find((s) => s.monitor.get_connector() === m.name)

/** the window as the user sees it now, or null when an effect would show something that isn't there */
function visible(q: Query, address: string) {
  const c = q.clients.find((c) => c.address === address)
  const m = c && q.monitors.find((m) => m.id === c.monitor)
  if (!c || !m || m.transform !== 0 || !c.mapped || c.hidden || c.fullscreen) return null
  const ws = shownOn(m)
  if (c.workspace.id !== ws && !c.pinned) return null
  const shown = q.clients.filter((w) => w.mapped && !w.hidden && w.monitor === m.id && (w.workspace.id === ws || w.pinned))
  if (shown.some((w) => w.fullscreen > 1)) return null
  return { c, m, shown }
}

// ---------- textures ----------

type Ppm = { path: string; shot: Promise<boolean> }

function head(path: string): Uint8Array {
  const stream = Gio.File.new_for_path(path).read(null)
  const bytes = stream.read_bytes(128, null)
  stream.close(null)
  return bytes.get_data() ?? new Uint8Array()
}

// read in one go: a few MB from tmpfs is a millisecond or two, while Gio's async read takes 30 (and the
// first one in a process nearly a second)
function raw(path: string): Gdk.Texture | null {
  if (!path) return null
  try {
    const [bytes] = Gio.File.new_for_path(path).load_bytes(null)
    const h = ppmHeader(GLib.Bytes.new_from_bytes(bytes, 0, Math.min(40, bytes.get_size())).get_data()!)
    return h && Gdk.MemoryTexture.new(h.w, h.h, Gdk.MemoryFormat.R8G8B8, GLib.Bytes.new_from_bytes(bytes, h.offset, h.w * h.h * 3), h.w * 3)
  } catch (e) {
    console.error("dock: effect capture unreadable", e)
    return null
  }
}

type Picture = { texture: Gdk.Texture; opaque: boolean }

/**
 * The capture as a texture. A window that is opaque is read from the PPM, which needs no decoding;
 * one with its own alpha from the PNG, decoded off the main thread.
 */
async function load(png: Ppm, ppm: Ppm | null): Promise<Picture | null> {
  if (!(await png.shot)) return null
  const opaque = opaqueCorner(head(png.path))
  if (ppm && opaque && (await ppm.shot)) {
    const texture = raw(ppm.path)
    if (texture) return { texture, opaque }
  }
  const pixbuf = await decode(png.path, -1, -1)
  return pixbuf && { texture: Gdk.Texture.new_for_pixbuf(pixbuf), opaque }
}

// ---------- one effect ----------

const after = (ms: number) =>
  new Promise<void>((resolve) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      resolve()
      return GLib.SOURCE_REMOVE
    }),
  )

const rectOf = (r: Rect, scale: number): Rect => ({ x: r.x / scale, y: r.y / scale, w: r.w / scale, h: r.h / scale })

let shots = 0

export class Effect {
  site: DockSite | null = null
  private dir: "minimize" | "restore"
  private kind: "genie" | "scale"
  private win: EffectWindow
  private workspace = "" // restore: where the window goes
  private over = false
  private view: InstanceType<typeof View> | null = null
  private scale = 1
  private origin = { x: 0, y: 0 } // the monitor's, global logical px
  private from: Rect = { x: 0, y: 0, w: 0, h: 0 } // the window
  private to: Rect = { x: 0, y: 0, w: 0, h: 0 } // the picture in the dock
  private offset = { x: 0, y: 0 } // the dock surface's origin on this overlay
  private radius = 0
  private texture: Gdk.Texture | null = null
  private tile: { icon: Parameters<InstanceType<typeof DockStrip>["paintIcon"]>[1]; size: number } | null = null
  private bands: Float64Array = new Float64Array(0)
  private along = new Float64Array(2)
  private count = 0
  private t = 0
  private moving = false
  private started = 0
  private previous = -1
  private tickId = 0
  private watchdog = 0
  private painted = false
  private waiting: { frames: number; done: (ok: boolean) => void } | null = null
  private alpha = 1 // restore: the window's opacity, read before it is hidden
  private inSight = true // restore: the dock was up, so there is a tile to start from
  private hidden = false // the real window is tagged unseen
  private tagged = false // it has been, at some point
  private tag = ""
  private files: string[] = []
  private png: Ppm
  private early: Promise<Picture | null> | null = null // restore: the window as it was while parked
  private asked: Promise<Query>
  private t0 = now()

  constructor(dir: "minimize" | "restore", kind: "genie" | "scale", win: EffectWindow, workspace: string) {
    this.workspace = workspace
    this.dir = dir
    this.kind = kind
    this.win = win
    this.tag = `window = "address:${win.address}"`
    runs++
    last = { dir, kind }
    GLib.mkdir_with_parents(DIR, 0o700)
    this.png = this.shoot("png")
    this.asked = query(win.address)
    this.asked.catch(console.error)
    this.arm()
  }

  private mark(name: string) {
    last[name] = Math.round(now() - this.t0)
  }

  private shoot(type: "ppm" | "png"): Ppm {
    const path = `${DIR}/${++shots}.${type}`
    this.files.push(path)
    const shot = shoot(this.win.stableId, path, type).then((ok) => {
      this.mark("capture")
      if (this.over) rm(path) // nobody will read it
      return ok
    })
    return { path, shot }
  }

  /** capture, and the file's path once it is there ("" reads as no picture) */
  private async taken(type: "ppm" | "png") {
    const file = this.shoot(type)
    return (await file.shot) ? file.path : ""
  }

  private arm() {
    this.watchdog = GLib.timeout_add(GLib.PRIORITY_DEFAULT, WATCHDOG, () => {
      this.watchdog = 0
      if (held !== null) this.arm()
      else {
        console.error(`dock: ${this.dir} effect overran`)
        this.cancel()
      }
      return GLib.SOURCE_REMOVE
    })
  }

  /** resolves false when `step` takes longer than the window may be kept waiting, or fails */
  private async inTime(step: Promise<boolean>): Promise<boolean> {
    let timer = 0
    const limit = new Promise<boolean>((resolve) => {
      timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COVER_LIMIT, () => {
        timer = 0
        resolve(false)
        return GLib.SOURCE_REMOVE
      })
    })
    const ok = await Promise.race([step.catch((e) => (console.error("dock: effect failed", e), false)), limit])
    if (timer) GLib.source_remove(timer)
    if (!ok) this.cancel()
    return ok && !this.over
  }

  // ── onto the screen ────────────────────────────────────────────────────

  /** bring the dock up and the overlay onto `m`; false when the dock may not be on screen */
  private map(m: Monitor, site: DockSite): boolean {
    this.site = site
    this.origin = { x: m.x, y: m.y }
    this.scale = m.scale
    site.vis.hold("effect", true)
    if (!site.vis.visible) return false
    const o = overlayOn(site.monitor)
    this.view = o.view
    o.view.paint = (s) => this.draw(s)
    return true
  }

  /** resolves once what is drawn now has reached the screen */
  private onScreen(): Promise<boolean> {
    return new Promise((resolve) => {
      if (this.over || !this.view) return resolve(false)
      this.waiting?.done(false)
      this.painted = false
      this.waiting = { frames: 2, done: resolve }
      this.view.queue_draw()
      this.wake()
    })
  }

  wake() {
    if (this.over || !this.view || this.tickId) return
    this.previous = -1
    this.tickId = this.view.add_tick_callback((_w, clock: Gdk.FrameClock) => this.tick(clock))
  }

  /**
   * Minimize: the overlay, showing the window as it is, onto the screen. `ppm` is the thumbnail's
   * capture. Resolves when the window may be moved.
   */
  cover(ppm: Ppm | null): Promise<boolean> {
    return this.inTime(this.dir === "minimize" ? this.coverWindow(ppm) : this.coverTile())
  }

  private async coverWindow(ppm: Ppm | null): Promise<boolean> {
    const q = await this.asked
    const v = visible(q, this.win.address)
    const site = v && siteOn(v.m)
    if (this.over || !v || !site || covered(seen(v.c), v.shown.map(seen))) return false
    // mapped before the capture is read: the surface's round trips run alongside
    if (!this.map(v.m, site)) return false
    this.mark("mapped")
    ppm ??= this.shoot("ppm")
    const full = (await load(this.png, ppm))?.texture
    this.mark("load")
    if (this.over || !full) return false
    this.radius = q.radius
    this.place(v.c, full, q.opacity(v.c.focusHistoryID === 0))
    this.t = 0
    const ok = await this.onScreen()
    this.mark("shown")
    if (ok && this.win.veil) site.controller.veil(this.win.key)
    return ok
  }

  // the window's rect and its baked picture: cropped to the px Hyprland draws, rounded, at its opacity
  private place(c: Client, full: Gdk.Texture, alpha: number) {
    const px = devicePx(c.at, c.size, this.origin, this.scale)
    this.from = rectOf(px, this.scale)
    const s = Gtk.Snapshot.new()
    R.init(0, 0, px.w, px.h)
    s.push_opacity(alpha)
    // `scale` rounds its own, lerped corners
    s.push_rounded_clip(RR.init_from_rect(R, this.kind === "genie" ? this.radius * this.scale : 0))
    s.append_texture(full, R2.init(0, 0, full.get_width(), full.get_height()))
    s.pop()
    s.pop()
    const renderer = this.view!.get_native()!.get_renderer()!
    this.texture = renderer.render_texture(s.to_node()!, R)
    this.bands = new Float64Array(ROW) // one band: the whole window, until the pour starts
  }

  // the thumbnail is made while the window pours: ask again once the dock's drawing is needed
  private fetch() {
    if (handover(this.t) > 0) this.tile = this.site!.controller.landing(this.win.key) ?? this.tile
  }

  /** what the dock draws for the item, and the rect its picture has there */
  private land(): boolean {
    const l = this.site!.controller.landing(this.win.key)
    if (!l) return false
    this.tile = l
    const dx = Math.round((l.origin.x - this.origin.x) * this.scale) / this.scale
    const dy = Math.round((l.origin.y - this.origin.y) * this.scale) / this.scale
    this.offset = { x: dx, y: dy }
    const picture = thumbRects(l.icon.rect, l.icon.scale, this.scale).picture
    this.to = { x: picture.x + dx, y: picture.y + dy, w: picture.w, h: picture.h }
    return true
  }

  private async coverTile(): Promise<boolean> {
    const q = await this.asked
    const ws = this.workspace
    const m = q.monitors.find(
      (m) => !m.specialWorkspace.id && (String(m.activeWorkspace.id) === ws || `name:${m.activeWorkspace.name}` === ws),
    )
    const site = m && siteOn(m)
    if (this.over || !m || !site || m.transform !== 0) return false
    if (q.clients.some((c) => c.monitor === m.id && c.workspace.id === m.activeWorkspace.id && c.fullscreen > 1)) return false
    // a hidden dock is only now sliding in: a tile drawn where it will be would pop up on its own
    this.inSight = site.vis.visible
    if (!this.map(m, site) || !this.land()) return false
    this.radius = q.radius
    this.alpha = q.opacity(true) // it comes back focused
    // the parked window's size is often the size it comes back at
    this.early = load(this.png, this.shoot("ppm"))
    this.t = 1
    if (!(await this.onScreen())) return false
    this.mark("shown")
    if (this.win.veil) site.controller.veil(this.win.key)
    return true
  }

  // ── the pour ───────────────────────────────────────────────────────────

  private start() {
    const strips = stripCount(this.from, this.to, this.site!.position, this.scale, EASE.standard, MAX_STRIPS)
    this.bands = new Float64Array(strips * ROW)
    last.strips = strips
    this.moving = true
    this.started = 0
    this.wake()
  }

  /** minimize: the window has gone, so pour what is left of it into the dock */
  pourAway() {
    if (this.over) return
    this.mark("moved")
    if (!this.land()) return this.cancel()
    this.start()
  }

  /** restore: the commands that keep the window unseen while it moves back, or none when the effect is off */
  hide(): string[] {
    if (this.over) return []
    this.hidden = this.tagged = true
    ask(`eval hl.timer(function() hl.dispatch(hl.dsp.window.tag({ tag = "-dock-unseen", ${this.tag} })) end, { timeout = ${UNSEEN_LIMIT}, type = "oneshot" })`).catch(console.error)
    return [
      `dispatch hl.dsp.window.set_prop({ ${this.tag}, prop = "no_anim", value = "1" })`,
      `dispatch hl.dsp.window.tag({ tag = "+dock-unseen", ${this.tag} })`,
    ]
  }

  /** restore: the window is back, unseen; pour it out of the dock to where it now is */
  async pourOut() {
    // ended while the window was on its way: the tag may have landed after its removal
    if (this.over) return void (this.tagged && ask(`dispatch hl.dsp.window.tag({ tag = "-dock-unseen", ${this.tag} })`).catch(console.error))
    this.mark("moved")
    const ready = async () => {
      let q = await query(this.win.address)
      const c = q.clients.find((c) => c.address === this.win.address)
      const m = c && q.monitors.find((m) => m.id === c.monitor)
      // a window that did not move is still on the parked workspace
      if (this.over || !c || !m || c.fullscreen || c.workspace.id !== shownOn(m) || m.name !== this.site!.monitor.get_connector()) return false
      const px = devicePx(c.at, c.size, this.origin, this.scale)
      let picture = await this.early
      this.early = null
      let full = picture?.texture
      if (!full || Math.abs(full.get_width() - px.w) > 1 || Math.abs(full.get_height() - px.h) > 1) {
        await after(REDRAW)
        if (this.over) return false
        // the first capture said which format this window needs
        full = picture?.opaque ? (raw(await this.taken("ppm")) ?? undefined) : (await load(this.shoot("png"), null))?.texture
        // grim can die on a window whose size is still changing: once more, now it has settled
        if (!full && !this.over) full = (await load(this.shoot("png"), this.shoot("ppm")))?.texture
        last.recaptured = 1
      }
      if (this.over || !full) return false
      this.mark("load")
      this.place(c, full, this.alpha)
      return true
    }
    const ok = await ready().catch((e) => (console.error("dock: effect failed", e), false))
    if (this.over) return
    if (!ok) return this.cancel()
    this.start()
  }

  private tick(clock: Gdk.FrameClock): boolean {
    if (this.over) return GLib.SOURCE_REMOVE
    const time = clock.get_frame_time() / 1000
    const [period] = clock.get_refresh_info(0)
    const frame = period ? period / 1000 : 1000 / 60
    const w = this.waiting
    if (w && this.painted && --w.frames === 0) {
      this.waiting = null
      w.done(true)
    }
    if (this.moving) {
      if (!this.started) {
        this.started = time - frame // this frame already moves
        this.mark("moving")
      }
      // let go, a held pour goes on from where it was held
      if (held !== null) this.started = time - (this.dir === "minimize" ? held : 1 - held) * MOTION.enter
      const p = Math.min(1, (time - this.started) / MOTION.enter)
      const t = held ?? (this.dir === "minimize" ? p : 1 - p)
      if (held === null && this.previous >= 0) {
        keep(intervals, time - this.previous)
        if (time - this.previous > frame * 1.5) late++
      }
      this.previous = held === null ? time : -1
      const missing = this.win.veil && !this.tile?.icon.thumb && handover(t) > 0 // the thumbnail may still be coming
      if (t !== this.t || missing) {
        this.t = t
        this.fetch()
        this.view!.queue_draw()
      }
      if (held === null && p >= 1) {
        this.moving = false
        this.finish().catch((e) => (console.error("dock: effect failed", e), this.cancel()))
      }
    }
    if (this.moving || this.waiting) return GLib.SOURCE_CONTINUE
    this.tickId = 0
    return GLib.SOURCE_REMOVE
  }

  // the last frame is exactly what goes under it: put that there, let it reach the screen, then unmap
  private async finish() {
    if (this.dir === "minimize") {
      this.site!.controller.veil(null)
      // the dock's surface needs its own frame
      await this.onScreen()
    } else {
      await this.reveal()
    }
    await this.onScreen()
    this.mark("end")
    this.cancel()
  }

  private async reveal() {
    if (!this.hidden) return
    this.hidden = false
    const anim = (value: string) => `dispatch hl.dsp.window.set_prop({ ${this.tag}, prop = "no_anim", value = "${value}" })`
    await ask(`[[BATCH]]${anim("1")} ; dispatch hl.dsp.window.tag({ tag = "-dock-unseen", ${this.tag} })`)
    after(SETTLE).then(() => ask(anim("unset")).catch(console.error))
  }

  // ── drawing ────────────────────────────────────────────────────────────

  private draw(s: Gtk.Snapshot) {
    const before = now()
    const t = this.t
    const u = handover(t)
    const tex = this.texture
    // at t 0 both kinds draw the window whole, wherever it will land
    if (tex && u < 1) {
      // a thumbnail covers the picture as it fades in; an icon doesn't, so the picture fades out too
      if (u > 0) s.push_opacity(1 - u * u)
      if (this.kind === "genie") this.genie(s, tex, t)
      else {
        const r = scaled(t, this.from, this.to, this.radius, THUMB_RADIUS, EASE.standard)
        R.init(r.rect.x, r.rect.y, r.rect.w, r.rect.h)
        s.push_rounded_clip(RR.init_from_rect(R, r.radius))
        this.append(s, tex, r.rect.x, r.rect.y, r.rect.w, r.rect.h)
        s.pop()
      }
      if (u > 0) s.pop()
    }
    if (u > 0 && this.tile && this.inSight) {
      s.save()
      s.translate(P.init(this.offset.x, this.offset.y))
      s.push_opacity(u)
      this.site!.strip.paintIcon(s, this.tile.icon, this.tile.size, this.scale)
      s.pop()
      s.restore()
    }
    this.painted = tex !== null || this.tile !== null
    if (this.moving) keep(costs, now() - before)
  }

  // pixel-exact at 1:1, which append_scaled_texture is not. No mipmaps once it shrinks: making them
  // nearly doubled the late frames, for detail that is gone in a quarter of a second
  private append(s: Gtk.Snapshot, tex: Gdk.Texture, x: number, y: number, w: number, h: number) {
    s.append_texture(tex, R2.init(x, y, w, h))
  }

  private genie(s: Gtk.Snapshot, tex: Gdk.Texture, t: number) {
    const position = this.site!.position
    const side = position !== "bottom"
    const b = this.bands
    this.count = funnel(b, this.along, t, this.from, this.to, b.length / ROW, position, EASE.standard, this.scale)
    const [start, size] = this.along
    const half = 0.5 / this.scale
    // strips are clipped on whole rows, which only anti-aliases a steep side. Once a side runs shallow the
    // outline is a path; until then it isn't worth its mask, which grows with the funnel
    const path = shallow(b, this.count) ? new Gsk.PathBuilder() : null
    if (path) {
      for (let pass = 0; pass < 2; pass++)
        for (let j = 0; j < this.count; j++) {
          const i = pass ? this.count - 1 - j : j
          const a0 = b[i * ROW] + (i ? half : 0)
          const a1 = b[i * ROW + 1] - (i < this.count - 1 ? half : 0)
          const x = b[i * ROW + 2] + (pass ? b[i * ROW + 3] : 0)
          const [first, second] = pass ? [a1, a0] : [a0, a1]
          if (!j && !pass) side ? path.move_to(first, x) : path.move_to(x, first)
          else side ? path.line_to(first, x) : path.line_to(x, first)
          side ? path.line_to(second, x) : path.line_to(x, second)
        }
      path.close()
      s.push_fill(path.to_path(), Gsk.FillRule.WINDING)
    }
    for (let i = 0; i < this.count; i++) {
      const a = b[i * ROW]
      const length = b[i * ROW + 1] - a
      // as wide as its neighbours, so the path has picture to cut
      let c = b[i * ROW + 2]
      let end = c + b[i * ROW + 3]
      for (let n = Math.max(0, i - 1); path && n < Math.min(this.count, i + 2); n++) {
        c = Math.min(c, b[n * ROW + 2])
        end = Math.max(end, b[n * ROW + 2] + b[n * ROW + 3])
      }
      const w = end - c
      s.push_clip(side ? R.init(a, c, length, w) : R.init(c, a, w, length))
      if (side) this.append(s, tex, start, c, size, w)
      else this.append(s, tex, c, start, w, size)
      s.pop()
    }
    if (path) s.pop()
  }

  // ── off the screen ─────────────────────────────────────────────────────

  /** take everything down, at whatever point; safe to call again */
  cancel() {
    if (this.over) return
    this.over = true
    if (running === this) running = null
    if (this.watchdog) GLib.source_remove(this.watchdog)
    if (this.view) {
      if (this.tickId) this.view.remove_tick_callback(this.tickId)
      this.view.paint = null
      overlay!.win.visible = false
    }
    this.tickId = 0
    this.moving = false
    this.waiting?.done(false)
    this.waiting = null
    this.reveal().catch(console.error)
    this.site?.controller.veil(null)
    this.site?.vis.hold("effect", false)
    this.texture = null
    this.tile = null
    this.early = null
    this.files.forEach(rm)
    // full-size textures are held until their wrappers are collected: don't wait for that to happen
    GLib.idle_add(GLib.PRIORITY_LOW, () => {
      ;(globalThis as unknown as { imports: { system: { gc(): void } } }).imports.system.gc()
      return GLib.SOURCE_REMOVE
    })
  }
}

/**
 * An effect for a window about to move, or null when it moves without one. One runs at a time: asking
 * again ends the running one and moves without.
 */
export function beginEffect(dir: "minimize" | "restore", win: EffectWindow, workspace = ""): Effect | null {
  if (running) {
    running.cancel()
    return null
  }
  const c = config.get()
  if (c.minimizeEffect === "none" || !c.enabled || !animationsOn() || !sites.size) return null
  try {
    return (running = new Effect(dir, c.minimizeEffect, win, workspace))
  } catch (e) {
    console.error("dock: effect failed", e)
    return null
  }
}
