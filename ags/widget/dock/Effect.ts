import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import { Gdk, Gtk } from "ags/gtk4"
import { config } from "./store.ts"
import { ask } from "./minimize.ts"
import { covered, devicePx, opacityOf, type Seen } from "./genieModel.ts"
import { thumbRects } from "./minimizeModel.ts"
import { animationsOn, MOTION } from "../common/motion"
import { CURVES } from "../common/motionTokens"
import type { FxStage } from "gi://DockFx"
import type { DockController } from "./controller.ts"
import type { DockStrip } from "./DockStrip.ts"
import type { Visibility } from "./visibility.ts"
import type { Position, Rect } from "./types.ts"

// The genie and scale effects of minimize and restore. service.ts says what goes where and this decides
// the steps; native/dockfx draws them, on a thread of its own, so nothing that happens here (or in the
// rest of the shell) can hold up a frame. An effect may give up at any point, and the window is then
// moved just as without it: nothing here decides where a window ends up.

const WATCHDOG = 1500 // the overlay never outlives this
const COVER_LIMIT = 300 // the window waits no longer than this for the overlay
const SETTLE = 150 // as minimize.ts: no_anim stays on until Hyprland has applied the change
const UNSEEN_LIMIT = 3000 // Hyprland shows the window again by itself if the shell is gone
const DRAWN_LIMIT = 200 // the dock draws what it was asked to well within this
const THUMB_RADIUS = 8 // the dock's thumbnail corners: `scale` ends with them
const LATE_THUMB = 0.7 // of the pour: the dock's picture is needed soon after
const TILE_ROOM = 8 // logical px around an icon that its badge may reach into
const SIDES: Record<Position, number> = { bottom: 0, left: 1, right: 2 }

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
  startStage()
    .then(() => rehearse(site))
    .catch(console.error)
  return () => {
    sites.delete(site)
    if (running?.site === site) running.cancel()
  }
}

// ---------- the stage ----------

let stage: FxStage | null = null
let starting: Promise<void> | null = null
let serial = 0
const answers = new Map<number, (size: { w: number; h: number } | null) => void>()

/** started with the dock, long before the first effect: its shaders are compiled by then */
const startStage = () => (starting ??= makeStage())

async function makeStage() {
  try {
    const lib = (await import("gi://DockFx")).default
    const s = lib.Stage.new(...CURVES.standard)
    const answer = (n: number, size: { w: number; h: number } | null) => {
      const f = answers.get(n)
      answers.delete(n)
      f?.(size)
    }
    s.connect("captured", (_s, n, w, h) => answer(n, w ? { w, h } : null))
    s.connect("shown", (_s, n) => answer(n, { w: 0, h: 0 }))
    s.connect("poured", (_s, n) => answer(n, { w: 0, h: 0 }))
    s.connect("failed", (_s, forGood) => {
      if (forGood) stage = null
      running?.cancel()
    })
    stage = s
    if (held !== null) s.hold(held)
  } catch (e) {
    console.warn(`dock: gi://DockFx unavailable, windows minimize without an effect (native/dockfx/rebuild.sh): ${e}`)
  }
}

/** and its buffers made, so the first effect costs what any other does */
async function rehearse(site: DockSite) {
  if (!stage || config.get().minimizeEffect === "none") return
  const monitors: Monitor[] = JSON.parse(await ask("j/monitors"))
  const m = monitors.find((m) => m.name === site.monitor.get_connector())
  if (m && !running) stage?.rehearse(m.name, m.width, m.height)
}

/** ask the stage for something and wait for its answer: null when it failed or the effect ended first */
const request = (send: (n: number) => void) =>
  new Promise<{ w: number; h: number } | null>((resolve) => {
    const n = ++serial
    answers.set(n, resolve)
    send(n)
  })

// ---------- measurements (`dock stats`) ----------

let runs = 0
let last: Record<string, number | string> = {}
const now = () => GLib.get_monotonic_time() / 1000

/** `stage`: what reached the screen, by the compositor's own timestamps */
export const effectStats = () => ({ runs, stage: stage ? JSON.parse(stage.dup_stats()) : null, last })

/** hold every effect at `t` (stills for the tests); null lets it finish */
export function holdEffect(t: number | null) {
  held = t
  stage?.hold(t ?? -1)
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
  width: number
  height: number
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

// ---------- one effect ----------

const after = (ms: number) =>
  new Promise<void>((resolve) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      resolve()
      return GLib.SOURCE_REMOVE
    }),
  )

export class Effect {
  site: DockSite | null = null
  private stage: FxStage
  private dir: "minimize" | "restore"
  private kind: "genie" | "scale"
  private win: EffectWindow
  private workspace: string // restore: where the window goes
  private over = false
  private scale = 1
  private origin = { x: 0, y: 0 } // the monitor's, global logical px
  private radius = 0
  private tile = "" // the rect of the tile the stage has, once it has one
  private pouring = 0 // since when
  private pictured = false // that tile shows what the dock will: a thumbnail, or an icon that needs none
  private inSight = true // restore: the dock was up, so there is a tile to start from
  private watchdog = 0
  private tickId = 0
  private alpha = 1 // restore: the window's opacity, read before it is hidden
  private hidden = false // the real window is tagged unseen
  private tagged = false // it has been, at some point
  private tag: string
  private shot: Promise<{ w: number; h: number } | null>
  private asked: Promise<Query>
  private t0 = now()

  constructor(stage: FxStage, dir: "minimize" | "restore", kind: "genie" | "scale", win: EffectWindow, workspace: string) {
    this.stage = stage
    this.workspace = workspace
    this.dir = dir
    this.kind = kind
    this.win = win
    this.tag = `window = "address:${win.address}"`
    runs++
    last = { dir, kind }
    this.shot = this.capture()
    this.asked = query(win.address)
    this.asked.catch(console.error)
    this.arm()
  }

  private mark(name: string) {
    last[name] = Math.round(now() - this.t0)
  }

  /** `drawn`: the size the window was just given, which its app has to draw first */
  private async capture(drawn?: { w: number; h: number }) {
    const id = this.win.stableId
    const size = await request((n) => (drawn ? this.stage.recapture(n, id, drawn.w, drawn.h) : this.stage.capture(n, id)))
    this.mark("capture")
    return size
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

  // ── onto the screen ────────────────────────────────────────────────────

  /**
   * The overlay onto the screen, showing what is there already: the window, or on its way back the tile
   * in the dock. Resolves when the window may be moved; false when that took too long or cannot be.
   */
  async cover(): Promise<boolean> {
    let timer = 0
    const limit = new Promise<boolean>((resolve) => {
      timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COVER_LIMIT, () => {
        timer = 0
        resolve(false)
        return GLib.SOURCE_REMOVE
      })
    })
    const step = this.dir === "minimize" ? this.coverWindow() : this.coverTile()
    const ok = await Promise.race([step.catch((e) => (console.error("dock: effect failed", e), false)), limit])
    if (timer) GLib.source_remove(timer)
    if (!ok) this.cancel()
    return ok && !this.over
  }

  /** bring the dock up and the overlay onto `m`; false when the dock may not be on screen */
  private open(m: Monitor, site: DockSite): boolean {
    this.site = site
    this.origin = { x: m.x, y: m.y }
    this.scale = m.scale
    site.vis.hold("effect", true)
    if (!site.vis.visible) return false
    this.stage.open(m.name, m.width, m.height)
    return true
  }

  /** draw at `t`; resolves once that has reached the screen */
  private async onScreen(t: number): Promise<boolean> {
    if (this.over) return false
    return !!(await request((n) => this.stage.show(n, t))) && !this.over
  }

  private async coverWindow(): Promise<boolean> {
    const q = await this.asked
    const v = visible(q, this.win.address)
    const site = v && siteOn(v.m)
    if (this.over || !v || !site || covered(seen(v.c), v.shown.map(seen))) return false
    // mapped while the capture is under way
    if (!this.open(v.m, site)) return false
    if (!(await this.shot) || this.over) return false
    this.radius = q.radius
    this.place(v.c, q.opacity(v.c.focusHistoryID === 0))
    const ok = await this.onScreen(0)
    this.mark("shown")
    if (ok && this.win.veil) site.controller.veil(this.win.key)
    return ok
  }

  /** where the window is, and how Hyprland draws it */
  private place(c: Client, alpha: number) {
    const { x, y, w, h } = devicePx(c.at, c.size, this.origin, this.scale)
    this.stage.set_window(x, y, w, h, this.radius * this.scale, alpha, this.kind === "scale", SIDES[this.site!.position])
  }

  /** the captured window as a small PNG at `path`, made off the main thread */
  thumbnail(path: string, max: number): Promise<boolean> {
    return new Promise((resolve) =>
      this.stage.save_async(path, max, null, (s, res) => {
        try {
          resolve(s!.save_finish(res))
        } catch (e) {
          console.error("dock: thumbnail failed", e)
          resolve(false)
        }
      }),
    )
  }

  /** where the picture lands in the dock; false when it has no place there */
  private land(): boolean {
    const l = this.site!.controller.landing(this.win.key)
    if (!l) return false
    const { x, y } = this.offset(l.origin)
    const p = thumbRects(l.icon.rect, l.icon.scale, this.scale).picture
    const k = this.scale
    this.stage.set_target((p.x + x) * k, (p.y + y) * k, p.w * k, p.h * k, THUMB_RADIUS * k)
    this.dress()
    return true
  }

  /** the dock surface's origin on this monitor, on whole device px as Hyprland places it */
  private offset(origin: { x: number; y: number }) {
    const at = (v: number) => Math.round(v * this.scale) / this.scale
    return { x: at(origin.x - this.origin.x), y: at(origin.y - this.origin.y) }
  }

  /**
   * Give the stage what the dock draws for the item, to end with (or start from). Asked every frame of the
   * dock: the thumbnail is made while the window pours, and a pointer on the dock magnifies the icon.
   */
  private dress() {
    if (!this.inSight) return
    const l = this.site!.controller.landing(this.win.key)
    if (!l) return
    const k = this.scale
    const o = this.offset(l.origin)
    const r = l.icon.rect
    const x = Math.floor((r.x - TILE_ROOM) * k)
    const y = Math.floor((r.y - TILE_ROOM) * k)
    const box = { x, y, w: Math.ceil((r.x + r.w + TILE_ROOM) * k) - x, h: Math.ceil((r.y + r.h + TILE_ROOM) * k) - y }
    const place = Object.values(box).join()
    const pictured = !this.win.veil || !!l.icon.thumb
    // the thumbnail is on its way: a picture without it is only worth making if it doesn't come in time
    if (!pictured && (!this.pouring || now() - this.pouring < LATE_THUMB * MOTION.enter)) return
    if (place === this.tile && pictured === this.pictured) return
    const renderer = this.site!.strip.get_native()?.get_renderer()
    if (!renderer) return
    const s = Gtk.Snapshot.new()
    s.scale(k, k)
    this.site!.strip.paintIcon(s, l.icon, l.size, k)
    const node = s.to_node()
    if (!node) return
    const d = Gdk.TextureDownloader.new(renderer.render_texture(node, new Graphene.Rect().init(box.x, box.y, box.w, box.h)))
    d.set_format(Gdk.MemoryFormat.R8G8B8A8_PREMULTIPLIED)
    const [bytes, stride] = d.download_bytes()
    if (stride !== box.w * 4) return
    this.stage.set_tile(bytes, box.w, box.h, box.x + o.x * k, box.y + o.y * k, box.w, box.h)
    this.tile = place
    this.pictured = pictured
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
    this.pouring = 1 // it starts from the tile, whatever that has
    if (!this.open(m, site) || !this.land()) return false
    this.radius = q.radius
    this.alpha = q.opacity(true) // it comes back focused
    if (!(await this.onScreen(1))) return false
    this.mark("shown")
    if (this.win.veil) site.controller.veil(this.win.key)
    return true
  }

  // ── the pour ───────────────────────────────────────────────────────────

  private async pour(from: number, to: number) {
    this.mark("moving")
    this.pouring = now()
    this.tickId = this.site!.strip.add_tick_callback(() => {
      this.dress()
      return GLib.SOURCE_CONTINUE
    })
    if (await request((n) => this.stage.pour(n, from, to, MOTION.enter))) await this.finish()
  }

  /** minimize: the window has gone, so pour what is left of it into the dock */
  pourAway() {
    if (this.over) return
    this.mark("moved")
    if (!this.land()) return this.cancel()
    this.pour(0, 1).catch((e) => (console.error("dock: effect failed", e), this.cancel()))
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
      const q = await query(this.win.address)
      const c = q.clients.find((c) => c.address === this.win.address)
      const m = c && q.monitors.find((m) => m.id === c.monitor)
      // a window that did not move is still on the parked workspace
      if (this.over || !c || !m || c.fullscreen || c.workspace.id !== shownOn(m) || m.name !== this.site!.monitor.get_connector()) return false
      const px = devicePx(c.at, c.size, this.origin, this.scale)
      const fits = (s: { w: number; h: number } | null) => !!s && Math.abs(s.w - px.w) <= 1 && Math.abs(s.h - px.h) <= 1
      // a parked window keeps its size (hypr/conf/dock.lua), so this is often the size it comes back at
      let size = await this.shot
      if (!fits(size) && !this.over) {
        size = (await this.capture(px)) ?? size
        last.recaptured = 1
      }
      if (this.over || !size) return false
      this.place(c, this.alpha)
      return true
    }
    try {
      const ok = await ready()
      if (this.over) return
      if (ok) await this.pour(1, 0)
      else this.cancel()
    } catch (e) {
      console.error("dock: effect failed", e)
      this.cancel()
    }
  }

  // the last frame is exactly what goes under it: put that there, let it reach the screen, then unmap
  private async finish() {
    if (this.over) return
    this.mark("poured")
    const end = this.dir === "minimize" ? 1 : 0
    if (end) await this.unveil()
    else await this.reveal()
    // what is under it reaches the screen with one of these at the latest
    ;(await this.onScreen(end)) && (await this.onScreen(end))
    this.mark("end")
    this.cancel()
  }

  /** the dock draws the item itself again; resolves once it has */
  private unveil() {
    const { controller, strip } = this.site!
    if (!this.win.veil) return Promise.resolve()
    const before = strip.draws
    const until = now() + DRAWN_LIMIT
    controller.veil(null)
    return new Promise<void>((resolve) =>
      strip.add_tick_callback(() => {
        if (strip.draws === before && now() < until) return GLib.SOURCE_CONTINUE
        resolve()
        return GLib.SOURCE_REMOVE
      }),
    )
  }

  private async reveal() {
    if (!this.hidden) return
    this.hidden = false
    const anim = (value: string) => `dispatch hl.dsp.window.set_prop({ ${this.tag}, prop = "no_anim", value = "${value}" })`
    await ask(`[[BATCH]]${anim("1")} ; dispatch hl.dsp.window.tag({ tag = "-dock-unseen", ${this.tag} })`)
    after(SETTLE).then(() => ask(anim("unset")).catch(console.error))
  }

  // ── off the screen ─────────────────────────────────────────────────────

  /** take everything down, at whatever point; safe to call again */
  cancel() {
    if (this.over) return
    this.over = true
    if (running === this) running = null
    if (this.watchdog) GLib.source_remove(this.watchdog)
    if (this.tickId) this.site!.strip.remove_tick_callback(this.tickId)
    this.reveal().catch(console.error)
    this.site?.controller.veil(null)
    this.site?.vis.hold("effect", false)
    this.stage.close()
    // nothing it still asked for matters now
    const waiting = [...answers.values()]
    answers.clear()
    waiting.forEach((f) => f(null))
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
  if (!stage || c.minimizeEffect === "none" || !c.enabled || !animationsOn() || !sites.size) return null
  try {
    return (running = new Effect(stage, dir, c.minimizeEffect, win, workspace))
  } catch (e) {
    console.error("dock: effect failed", e)
    return null
  }
}
