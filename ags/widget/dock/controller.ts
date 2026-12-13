import Gio from "gi://Gio"
import GLib from "gi://GLib"
import cairo from "cairo"
import { Gdk, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import AstalHyprland from "gi://AstalHyprland"
import { config } from "./store.ts"
import { activeAddress, focusWindow, onLaunch, run } from "./service.ts"
import { cycle, decide, scrollSteps } from "./clickModel.ts"
import type { Click } from "./clickModel.ts"
import { TIMING } from "./configModel.ts"
import { bounce, bounceDone, bounceHeight, bounceStop, done, retarget, still, valueAt } from "./rampModel.ts"
import type { Bounce, Ramp } from "./rampModel.ts"
import { withLeaving } from "./itemsModel.ts"
import { EASE, MOTION } from "../common/motion"
import { fitIconSize, hitTest, layout, metricsFor, SPREAD, snap, thickness, toAxes, toRect } from "./layoutModel.ts"
import type { Layout, Slot } from "./layoutModel.ts"
import type { DockFrame, DrawIcon } from "./frame.ts"
import type { Item, Position, Rect } from "./types.ts"
import type { DockStrip } from "./DockStrip.ts"
import { iconFor, iconTexture, themed } from "./textures.ts"
import { openPath } from "../files/Files.tsx"

// Input, state and frame building for one dock surface. Events record what is wanted and call
// schedule(); one tick callback on the strip advances the ramps, builds the frame and removes itself
// as soon as nothing is moving.

const HOLD_SLOP = 8
const PRESSED_OPACITY = 0.7

function iconOf(item: Item) {
  if (item.kind === "app") return iconFor(item.app)
  if (item.kind === "minimized") return iconFor({ desktopId: null, key: item.win.appKey })
  if (item.kind === "stack") return themed("folder-download")
  if (item.kind === "trash") return themed(item.full ? "user-trash-full" : "user-trash")
  return null
}

function nameOf(item: Item): string | null {
  if (item.kind === "app") return item.app.name
  if (item.kind === "minimized") return item.win.title || item.win.appKey
  if (item.kind === "stack") return item.path.replace(/\/+$/, "").split("/").pop() || item.path
  if (item.kind === "trash") return "Trash"
  return null
}

type Entry = { item: Item; rect: Rect }
type Asset = { icon: Gio.Icon | null; sig: string; rest: Gdk.Texture | null; hi: Gdk.Texture | null }
// what depends only on the item list, config and surface, not on the pointer
type Fixed = { sig: string; slots: Slot[]; size: number; length: number; mag: number; rest: Layout }

const SAMPLES = 600
const animationsOn = () => Gtk.Settings.get_default()?.gtkEnableAnimations ?? true
/** a duration in ms, or 0 when GTK animations are off */
const ms = (d: number) => (animationsOn() ? d : 0)
const nowMs = () => GLib.get_monotonic_time() / 1000
/** presence heads out on `in`, comes back on `out` */
const easeOf = (r: Ramp) => (r.to === 0 ? EASE.in : EASE.out)
const HOP_PERIOD = MOTION.slide * 2
const HOP_HEIGHT = 0.45 // of the icon size

class Ring {
  private v: number[] = []
  total = 0 // samples pushed since start
  push(x: number) {
    this.v[this.total++ % SAMPLES] = x
  }
  /** samples in the window above `limit` */
  above(limit: number) {
    return this.v.filter((x) => x > limit).length
  }
  pct(p: number) {
    if (!this.v.length) return 0
    const a = [...this.v].sort((x, y) => x - y)
    return a[Math.min(a.length - 1, Math.floor(p * a.length))]
  }
}

export class DockController {
  private strip: DockStrip
  private monitor: Gdk.Monitor
  private position: Position
  private list: Item[] = []
  private shown: Item[] = [] // `list` plus the items still animating out
  private last = new Map<string, Item>() // last content of every shown key
  private presence = new Map<string, Ramp>()
  private shownSig = ""
  private primed = false // the first setItems has no animation
  private hops = new Map<string, Bounce>()
  private launching = new Map<string, { n: number; timer: number }>()
  private urgentNow = new Set<string>()
  private pointer: { x: number; y: number } | null = null
  private pressed: { key: string; x: number; y: number } | null = null
  private held = false
  private holdTimer = 0
  private entries: Entry[] = []
  private lay: Layout | null = null
  private current: DockFrame | null = null
  private region = ""
  private tickId = 0
  private hovering = false
  private strength: Ramp = still(0)
  private lastMain: number | null = null
  private fixed: Fixed | null = null
  private assets = new Map<string, Asset>()
  private ticks = 0
  private tickUs = new Ring()
  private intervalMs = new Ring()
  private lastTick = -1
  private lastMoveAt = -Infinity // frame-clock ms of the last pointer position change
  private moved = false
  private period = 0 // the output's frame period in ms, from the frame clock's refresh info
  private hypr = AstalHyprland.get_default()
  private ws = 0
  private cleanup: (() => void)[] = []
  /** the dock opens its menu here: `key` null is the placeholder (separator, empty dock) */
  onMenu: ((key: string | null, rect: Rect, alt: boolean) => void) | null = null
  private frozen = false // a menu is open: the magnification stays where it was
  private scrollAcc = 0
  private cycling: { key: string; address: string; timer: number } | null = null

  constructor(strip: DockStrip, monitor: Gdk.Monitor) {
    this.strip = strip
    this.monitor = monitor
    this.position = config.get().position

    strip.set_can_target(true)
    const motion = new Gtk.EventControllerMotion()
    motion.connect("motion", (_c, x: number, y: number) => {
      if (this.pressed && !this.held && Math.hypot(x - this.pressed.x, y - this.pressed.y) > HOLD_SLOP) this.stopHold()
      this.setPointer({ x, y })
    })
    motion.connect("enter", (_c, x: number, y: number) => this.setPointer({ x, y }))
    motion.connect("leave", () => {
      this.stopHold()
      this.setPointer(null)
    })
    strip.add_controller(motion)

    const scroll = new Gtk.EventControllerScroll({ flags: Gtk.EventControllerScrollFlags.VERTICAL })
    scroll.connect("scroll", (c: Gtk.EventControllerScroll, _dx: number, dy: number) => {
      this.scrolled(dy, c.get_unit() === Gdk.ScrollUnit.WHEEL ? "wheel" : "surface")
      return true
    })
    strip.add_controller(scroll)

    const click = new Gtk.GestureClick({ button: 0 })
    click.connect("pressed", (g: Gtk.GestureClick, _n: number, x: number, y: number) => {
      const hit = this.hitAt(x, y)
      this.held = false
      this.stopHold()
      if (!hit) {
        this.pressed = null
        // the empty dock: the placeholder menu
        if (g.get_current_button() === 3 && !this.frozen) this.onMenu?.(null, { x, y, w: 0, h: 0 }, false)
        return
      }
      this.pressed = { key: hit.item.key, x, y }
      if (g.get_current_button() === 1) {
        this.holdTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.hold, () => {
          this.holdTimer = 0
          this.held = true
          if (this.pressed) this.activate(this.pressed.key, { button: "right", shift: false, ctrl: false })
          this.schedule()
          return GLib.SOURCE_REMOVE
        })
      }
      this.schedule()
    })
    click.connect("released", (g: Gtk.GestureClick, _n: number, x: number, y: number) => {
      const p = this.pressed
      const held = this.held
      this.stopHold()
      this.pressed = null
      this.held = false
      this.schedule()
      if (!p || held) return
      const hit = this.hitAt(x, y)
      if (!hit || hit.item.key !== p.key) return
      const b = g.get_current_button()
      const mods = g.get_current_event_state()
      this.activate(p.key, {
        button: b === 2 ? "middle" : b === 3 ? "right" : "left",
        shift: !!(mods & Gdk.ModifierType.SHIFT_MASK),
        ctrl: !!(mods & Gdk.ModifierType.CONTROL_MASK),
      }, !!(mods & Gdk.ModifierType.ALT_MASK))
    })
    strip.add_controller(click)

    strip.onResize = () => this.schedule()
    const map = strip.connect("map", () => {
      this.region = ""
      this.schedule()
    })
    this.cleanup.push(() => strip.disconnect(map))
    this.ws = this.hypr.connect("notify::focused-workspace", () => this.schedule())
    this.cleanup.push(
      onLaunch((key) => {
        if (!config.get().bounce || !animationsOn()) return
        const now = nowMs()
        const it = this.list.find((i) => i.key === key)
        this.cancelLaunch(key)
        this.hops.set(key, bounce(now, HOP_PERIOD))
        const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.launch, () => {
          this.launching.get(key)!.timer = 0
          this.finishLaunch(key, nowMs())
          this.schedule()
          return GLib.SOURCE_REMOVE
        })
        this.launching.set(key, { n: it?.kind === "app" ? it.app.windows.length : 0, timer })
        this.schedule()
      }),
    )
  }

  private cancelLaunch(key: string) {
    const l = this.launching.get(key)
    if (l?.timer) GLib.source_remove(l.timer)
    this.launching.delete(key)
  }

  /** the launched app has a window (or we gave up): finish the hop in progress, then rest */
  private finishLaunch(key: string, now: number) {
    this.cancelLaunch(key)
    const b = this.hops.get(key)
    if (b) this.hops.set(key, bounceStop(b, now))
  }

  setItems(items: Item[]) {
    const now = nowMs()
    const animate = this.primed && animationsOn()
    const hop = animate && config.get().bounce
    const keys = items.map((i) => i.key)
    const want = new Set(keys)
    for (const i of items) this.last.set(i.key, i)
    for (const k of keys) {
      const r = this.presence.get(k)
      if (!r) this.presence.set(k, animate ? retarget(still(0), 1, now, ms(MOTION.enter), EASE.out) : still(1))
      else this.presence.set(k, retarget(r, 1, now, ms(MOTION.enter), easeOf(r)))
    }
    const all = withLeaving(this.shown.map((i) => i.key), keys)
    for (const k of all) {
      if (want.has(k)) continue
      const r = this.presence.get(k)
      if (animate && r) this.presence.set(k, retarget(r, 0, now, ms(MOTION.exit), easeOf(r)))
      else this.forget(k)
    }
    this.setShown(all.filter((k) => this.presence.has(k)))

    const urgent = new Set<string>()
    for (const i of items) {
      if (i.kind !== "app") continue
      const l = this.launching.get(i.key)
      if (l && i.app.windows.length > l.n) this.finishLaunch(i.key, now)
      if (!i.app.windows.some((w) => w.urgent)) continue
      urgent.add(i.key)
      if (hop && !this.urgentNow.has(i.key)) this.hops.set(i.key, bounce(now, HOP_PERIOD, 3))
    }
    this.urgentNow = urgent

    this.primed = true
    this.list = items
    this.region = ""
    this.fixed = null
    this.assets.clear()
    this.schedule()
  }

  private forget(key: string) {
    this.presence.delete(key)
    this.last.delete(key)
    this.hops.delete(key)
    this.cancelLaunch(key)
  }

  private setShown(keys: string[]) {
    this.shown = keys.map((k) => this.last.get(k)!)
    this.shownSig = keys.join("\n")
  }

  /** textures arrived or the theme changed */
  invalidate() {
    for (const a of this.assets.values()) a.sig = "" // look the textures up again; the icons stay
    this.schedule()
  }

  // Same path for real motion and `dock debug pointer`. Entering the rest input region starts
  // hovering; the region then grows to the envelope, and only leaving it (null) stops hovering.
  setPointer(at: { x: number; y: number } | null) {
    if (this.frozen) return
    const same = at && this.pointer && at.x === this.pointer.x && at.y === this.pointer.y
    this.pointer = at
    if (!same) this.moved = true
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (at && W && H) this.lastMain = toAxes(this.position, W, H, at.x, at.y).main
    const inside = at && this.within(at, this.hovering)
    if (!!inside !== this.hovering) {
      this.hovering = !!inside
      this.applyRegion()
      this.schedule()
    } else if (!same) this.schedule()
  }

  frame() {
    return this.current
  }

  /** a menu is open (or closed again): keep the magnification as it was, then let the pointer decide */
  freeze(on: boolean) {
    if (this.frozen === on) return
    this.pressed = null
    this.held = false
    this.stopHold()
    if (on) {
      this.frozen = true
    } else {
      this.frozen = false
      this.setPointer(null) // the next motion over the dock hovers again
    }
    this.schedule()
  }

  /** `ags request dock debug menu <key>` */
  openMenu(key: string): boolean {
    const e = this.entries.find((x) => x.item.key === key)
    if (!e || !this.onMenu) return false
    this.activate(key, { button: "right", shift: false, ctrl: false })
    return true
  }

  private scrolled(dy: number, unit: "wheel" | "surface") {
    if (this.frozen || !this.pointer) return
    const hit = this.hitAt(this.pointer.x, this.pointer.y)
    if (!hit || hit.item.kind !== "app") return
    const r = scrollSteps(this.scrollAcc, dy, unit)
    this.scrollAcc = r.acc
    if (!r.steps) return
    const shown = hit.item.app.windows.filter((w) => !w.minimized)
    if (!shown.length) return
    // focus lands a query later: a notch burst continues from the last target, not from the old focus
    const key = hit.item.key
    const live = this.cycling?.key === key && shown.some((w) => w.address === this.cycling!.address)
    const focused = activeAddress.get()
    let at = live ? this.cycling!.address : shown.some((w) => w.address === focused) ? focused! : shown[0].address
    for (let i = 0; i < Math.abs(r.steps); i++) at = cycle(shown, at, r.steps > 0 ? 1 : -1)
    if (this.cycling?.timer) GLib.source_remove(this.cycling.timer)
    const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 500, () => {
      this.cycling = null
      return GLib.SOURCE_REMOVE
    })
    this.cycling = { key, address: at, timer }
    focusWindow(at, true)
  }

  /** the resting body in screen (global) logical px; known before the surface is mapped */
  restBody(): Rect {
    const g = this.monitor.get_geometry()
    const f = this.fixedFor(g.width, g.height)
    const m = metricsFor(f.size)
    const r = toRect(this.position, g.width, g.height, f.rest.start, m.edge, f.rest.end - f.rest.start, thickness(f.size))
    return { x: r.x + g.x, y: r.y + g.y, w: r.w, h: r.h }
  }

  /** the fitted icon size at rest */
  restSize(): number {
    const g = this.monitor.get_geometry()
    return this.fixedFor(g.width, g.height).size
  }

  /** the dock was hidden or is about to be shown: forget the pointer, hover and hops so it appears at rest */
  reset() {
    this.stopHold()
    this.pressed = null
    this.held = false
    this.pointer = null
    this.lastMain = null
    this.hovering = false
    this.strength = still(0)
    this.hops.clear()
    this.region = ""
    this.schedule()
  }

  hitAt(x: number, y: number): { item: Item; rect: Rect } | null {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!this.lay || !W || !H) return null
    const { main, cross } = toAxes(this.position, W, H, x, y)
    const n = hitTest(this.lay, main)
    if (n < 0) return null
    const size = this.fixed?.size ?? 0
    const m = metricsFor(size)
    // a magnified icon reaches past the body
    if (cross < 0 || cross > m.edge + Math.max(thickness(size), m.pad + this.lay.items[n].size)) return null
    const item = this.shown[n]
    if (!item || this.presence.get(item.key)?.to === 0) return null // gone or leaving
    return this.entries.find((e) => e.item === item) ?? null
  }

  rects() {
    return this.entries.map((e) => ({ key: e.item.key, kind: e.item.kind, rect: e.rect }))
  }

  schedule() {
    // a hidden dock does no work; the strip's `map` handler schedules again when it shows
    if (!this.strip.get_mapped()) return
    this.tickId ||= this.strip.add_tick_callback(this.tick)
  }

  // `late`: samples in the window above 1.5 x the frame period (the clock's refresh interval, else the p50)
  stats() {
    const p50 = this.intervalMs.pct(0.5)
    const period = this.period || p50
    return {
      ticks: this.ticks,
      draws: this.strip.draws,
      tickUs: { n: this.tickUs.total, p50: this.tickUs.pct(0.5), p99: this.tickUs.pct(0.99) },
      intervalMs: { n: this.intervalMs.total, p50, p99: this.intervalMs.pct(0.99), late: this.intervalMs.above(1.5 * period), period },
    }
  }

  dispose() {
    this.stopHold()
    if (this.cycling?.timer) GLib.source_remove(this.cycling.timer)
    if (this.tickId) this.strip.remove_tick_callback(this.tickId)
    this.tickId = 0
    for (const k of [...this.launching.keys()]) this.cancelLaunch(k)
    this.hypr.disconnect(this.ws)
    this.cleanup.forEach((f) => f())
    this.strip.onResize = null
  }

  private tick = (_w: Gtk.Widget, clock: Gdk.FrameClock) => {
    const t0 = GLib.get_monotonic_time()
    const now = clock.get_frame_time() / 1000
    if (!this.period) this.period = clock.get_refresh_info(0)[0] / 1000
    if (this.moved) {
      this.moved = false
      this.lastMoveAt = now
    }
    this.strength = retarget(this.strength, this.hovering ? 1 : 0, now, ms(MOTION.base), EASE.out)
    this.build(now)
    this.ticks++
    this.tickUs.push(GLib.get_monotonic_time() - t0)
    if (this.lastTick >= 0) this.intervalMs.push(now - this.lastTick)
    // keep running while the ramp moves or the pointer moved within the last MOTION.base:
    // a moving pointer is one frame-paced run, not a restart per event
    if (!done(this.strength, now) || now - this.lastMoveAt < ms(MOTION.base) || this.animating(now)) {
      this.lastTick = now
      return GLib.SOURCE_CONTINUE
    }
    this.lastTick = -1
    this.tickId = 0
    return GLib.SOURCE_REMOVE
  }

  /** presence ramps or hops still running (build() has already dropped the finished ones) */
  private animating(now: number) {
    if (this.hops.size) return true
    for (const r of this.presence.values()) if (!done(r, now)) return true
    return false
  }

  /** forget what finished: hops that came to rest, items that finished leaving */
  private prune(now: number) {
    for (const [k, b] of this.hops) if (bounceDone(b, now)) this.hops.delete(k)
    const gone = this.shown.filter((i) => {
      const r = this.presence.get(i.key)
      return r && r.to === 0 && done(r, now)
    })
    if (!gone.length) return
    for (const i of gone) this.forget(i.key)
    this.setShown(this.shown.filter((i) => this.presence.has(i.key)).map((i) => i.key))
  }

  private stopHold() {
    if (this.holdTimer) GLib.source_remove(this.holdTimer)
    this.holdTimer = 0
  }

  private activate(key: string, click: Click, alt = false) {
    const item = this.list.find((i) => i.key === key)
    if (!item) return
    const rect = this.entries.find((e) => e.item.key === key)?.rect
    if (item.kind === "separator") {
      if (click.button === "right" && rect) this.onMenu?.(null, rect, false)
    } else if (item.kind === "app") {
      const a = decide(item.app, click, activeAddress.get(), config.get().clickFocused)
      if (a.type === "menu") rect && this.onMenu?.(key, rect, alt)
      else run(a, item.app)
    } else if (item.kind === "minimized") {
      if (click.button === "left") console.log("dock: restore (T13)", item.win.address)
    } else if (item.kind === "stack") {
      if (click.button === "left") openPath(item.path)
    } else if (item.kind === "trash") {
      if (click.button === "left") execAsync(["xdg-open", "trash:///"]).catch(console.error)
    }
  }

  private surfaceScale() {
    return this.strip.get_native()?.get_surface()?.get_scale() ?? this.monitor.get_scale()
  }

  private fixedFor(W: number, H: number): Fixed {
    const cfg = config.get()
    const mag = cfg.magnify ? cfg.magnification : 1
    const length = this.position === "bottom" ? W : H
    const sig = `${this.position}|${length}|${cfg.iconSize}|${mag}|${this.shownSig}`
    if (this.fixed?.sig === sig) return this.fixed
    const slots: Slot[] = this.shown.map((i) => ({ key: i.key, sep: i.kind === "separator" }))
    const size = fitIconSize(slots, cfg.iconSize, length, mag)
    this.fixed = { sig, slots, size, length, mag, rest: layout(slots, size, length) }
    this.region = ""
    return this.fixed
  }

  // the icon and its textures are looked up once, not per frame (desktop entries and icon names are slow)
  private assetFor(item: Item, size: number, mag: number, scale: number): Asset {
    const sig = `${size}|${mag}|${scale}`
    let a = this.assets.get(item.key)
    if (a && a.sig === sig && (!a.icon || (a.rest && (mag <= 1 || a.hi)))) return a
    const icon = a ? a.icon : iconOf(item)
    a = {
      icon,
      sig,
      rest: icon ? iconTexture(icon, Math.round(size * scale)) : null,
      hi: icon && mag > 1 ? iconTexture(icon, Math.round(size * mag * scale)) : null,
    }
    this.assets.set(item.key, a)
    return a
  }

  private build(now: number) {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!W || !H) return
    const position = this.position
    const cfg = config.get()
    this.prune(now)
    const list = this.shown
    const scale = this.surfaceScale()
    const f = this.fixedFor(W, H)
    const { size, mag } = f
    const strength = valueAt(this.strength, now, EASE.out)
    const at = strength > 0 ? this.lastMain : null
    let busy = false
    for (const r of this.presence.values()) if (!done(r, now)) busy = true
    const slots = busy
      ? f.slots.map((s) => {
          const r = this.presence.get(s.key)
          return r ? { ...s, presence: valueAt(r, now, easeOf(r)) } : s
        })
      : f.slots
    const l = at === null && !busy ? f.rest : layout(slots, size, f.length, at, strength, mag)
    const settled = strength === 0 && !busy
    const m = metricsFor(size)
    const th = thickness(size)
    const workspace = this.hypr.focusedWorkspace?.id ?? -1
    const pos = (v: number) => (settled ? snap(v, scale) : v)

    const start = pos(l.start)
    const body = toRect(position, W, H, start, m.edge, pos(l.end) - start, th)
    const icons: DrawIcon[] = []
    const separators: Rect[] = []
    const entries: Entry[] = []
    l.items.forEach((p, n) => {
      const item = list[n]
      const main = pos(p.start)
      if (p.sep) {
        const line = pos(p.start + p.size / 2 - 0.5)
        const r = toRect(position, W, H, line, m.edge + th * 0.2, 1, th * 0.6)
        separators.push(r)
        entries.push({ item, rect: r })
        return
      }
      const tex = this.assetFor(item, size, mag, scale)
      if (!tex.icon) return
      const wins = item.kind === "app" ? item.app.windows : []
      const resting = Math.abs(p.scale - 1) < 0.001 && p.presence >= 1
      const hop = this.hops.get(item.key)
      const lift = hop ? bounceHeight(hop, now) * size * HOP_HEIGHT : 0
      const rect = toRect(position, W, H, main, m.edge + m.pad + lift, resting ? size : p.size, resting ? size : p.size)
      entries.push({ item, rect })
      icons.push({
        key: item.key,
        rect,
        rest: tex.rest,
        hi: tex.hi,
        scale: resting ? 1 : p.scale,
        presence: p.presence,
        opacity: p.presence * (this.pressed?.key === item.key ? PRESSED_OPACITY : 1),
        dots: {
          n: cfg.indicators && p.presence >= 1 ? Math.min(wins.length, 3) : 0,
          here: wins.some((w) => w.workspaceId === workspace),
          urgent: wins.some((w) => w.urgent),
        },
        badge: null,
        progress: null,
      })
    })
    this.lay = l
    this.entries = entries

    const over = this.pointer && !this.frozen ? this.hitAt(this.pointer.x, this.pointer.y) : null
    const text = over ? nameOf(over.item) : null
    const label = over && text ? { text, anchor: over.rect } : null

    this.current = { position, body, radius: m.radius, pad: m.pad, icons, separators, label }
    this.strip.setFrame(this.current)
    this.applyRegion()
  }

  // the rest body stretched to the screen edge (the gap below it stays clickable), or while
  // hovering the whole magnified envelope; the rest passes through
  private regionRect(hover: boolean): Rect | null {
    const f = this.fixed
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!f || !W || !H) return null
    const m = metricsFor(f.size)
    const th = thickness(f.size)
    const grow = hover ? SPREAD * (f.mag - 1) * f.size : 0
    const a = Math.max(0, f.rest.start - grow)
    const b = Math.min(f.length, f.rest.end + grow)
    const across = hover ? Math.max(m.edge + th, m.edge + m.pad + f.size * f.mag) : m.edge + th
    return toRect(this.position, W, H, a, 0, b - a, across)
  }

  /** is the pointer inside the rest region (or, once hovering, the envelope)? */
  private within(at: { x: number; y: number }, hover: boolean) {
    const r = this.regionRect(hover)
    return !!r && at.x >= r.x && at.x < r.x + r.w && at.y >= r.y && at.y < r.y + r.h
  }

  private applyRegion() {
    const surface = this.strip.get_native()?.get_surface()
    const r = this.regionRect(this.hovering)
    if (!surface || !r) return
    const sig = `${this.strip.get_width()}x${this.strip.get_height()}:${r.x},${r.y},${r.w},${r.h}`
    if (sig === this.region) return
    this.region = sig
    const region = new cairo.Region()
    region.unionRectangle({ x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.w), height: Math.ceil(r.h) })
    surface.set_input_region(region)
    this.strip.queue_draw()
  }
}
