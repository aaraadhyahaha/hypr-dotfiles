import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { animationsOn, EASE, MOTION } from "../../common/motion"
import { GLASS, PRESETS, SPLITS_FROM, type PresetName } from "./config"
import { watchBackdrop } from "./backdrop"
import { lib, type GlassArea } from "./lib"
import {
  atRest, busyFrost, dropletShape, edgesOf, highlightInk, highlightRect, itemHighlight, lightGlass, luminance, nestedRadius,
  capShapes, joinShapes, rectOfEdges, regularGlass, sameRect, squishRect, stepDroplet, stepSpring, surfaceHighlightRect, type Edges, type GlassSpec, type Rect, type Spring,
} from "./glassModel"

// Liquid Glass for the bar (bar.glass). One Glass.Area spans the whole bar and draws every
// pill as a smooth union of rounded-rect SDFs; the bar's content sits on top in an overlay
// and is never refracted.
//
// Power: nothing here polls. The pills' rects are read on the frame clock's layout phase
// (which only runs when GTK relayouts for its own reasons), and a tick callback exists only
// while a spring or lens ramp is moving. Glass.Area renders only when a uniform changed.

// ---- the native helper: lib.ts (guarded import, shared with GlassSurface) ----
export { glassAvailable } from "./lib"

// ---- state ----

type Ramp = { from: number; to: number; t0: number; value: number } // eased over GLASS.motion.lensIn
const ramp = (v: number): Ramp => ({ from: v, to: v, t0: 0, value: v })
const rampTo = (r: Ramp, to: number) => {
  if (r.to !== to) Object.assign(r, { from: r.value, to, t0: -1 })
}

// An active / hover / open state, drawn by the shader as glass nested in its pill
type Highlight = {
  key: string // "ws" | "hover" | "open" | "cc" | "on:<n>"
  item: Gtk.Widget // the button it marks (a new item = the droplet travels)
  radius: number
  pill: Pill
  accent: boolean // accent tint (active, on) or the pill's ink (hover, open, anchor)
  alpha: number
  target: Rect
  edges: Edges
  moving: boolean
  lens: Ramp
  energy: Ramp // open state
  ink: "light" | "dark" | null // content colour on an accent highlight
  platter: boolean // static nested glass (a card, a tile, today), under the state highlights
  press: Spring // surface: its control is pressed (the control squishes, never the surface)
  pressed: number // like Pill.pressed: press start (ms), negative once released, 0 = up
}
// a platter: static nested glass on a surface, tinted with the content's ink or the accent
// (radius: its corner radius, logical px; default concentric with the surface, 999 = round)
export type PlatterKind = "ink" | "accent" | { tint: "ink" | "accent"; radius?: number }
type Platter = { tint: "ink" | "accent"; radius?: number }
type Item = { button: Gtk.Widget; menu: Gtk.MenuButton | null; platter?: Platter }

type Look = { ink: "light" | "dark"; tint: number; dim: number; frost: number }

type Pill = {
  name: string
  widget: Gtk.Widget | null // null: a demo ghost
  radius: number // corner radius of its shape, logical px (999 = capsule / circle)
  shown: boolean
  target: Rect | null
  rect: { x: Spring; y: Spring; w: Spring; h: Spring } | null
  lens: { from: number; to: number; t0: number; value: number }
  press: Spring
  pressed: number // frame time (ms) the press started, 0 = up
  tint: number
  dim: number
  frost: number // backdrop blur under this pill, logical px (busy backdrops)
  ink: "light" | "dark" // content colour over this pill (light glass flips the content, not the glass)
  worn?: "light" | "dark" // the ink class its content has now (a fused group's, else `ink`)
  at: { x: number; y: number } | null // press point, area coords (the press light spreads from it)
  merging?: boolean // hidden, flowing back into its source pill
  energy: Ramp // open state (the date menu's popover): accent brightening + a brighter rim
  items: Item[] // its buttons, for highlights
}

const spring = (x: number): Spring => ({ x, v: 0 })
const toRect = (r: Rect) => ({ x: spring(r.x), y: spring(r.y), w: spring(r.w), h: spring(r.h) })
// where a droplet hides inside its source pill: a dot at the centre whose edge stays more than
// the merge distance from the source's edge, so the smooth union's outline never feels it
// (a droplet parked on the source's own rect would swell the union by k/4 and pop on removal)
const core = (r: Rect): Rect => {
  const d = Math.max(2, Math.min(r.w, r.h) - 2 * (GLASS.shader.merge + 2))
  return { x: r.x + r.w / 2 - d / 2, y: r.y + r.h / 2 - d / 2, w: d, h: d }
}
const rectOf = (p: Pill): Rect | null =>
  p.rect ? { x: p.rect.x.x, y: p.rect.y.x, w: p.rect.w.x, h: p.rect.h.x } : null

type Params = Partial<Record<keyof typeof GLASS.shader, number>>
type Overrides = Params & { tint?: number }
export const MAX_SHAPES = 8 // per Glass.Area (native/glass/glass-area.c)
// a surface's own values for the adaptive tint (GLASS.tint, glassModel lightGlass)
export type TintSpec = Partial<Pick<GlassSpec, "contrast" | "worst" | "flip" | "lightWorst" | "base" | "max" | "maxDim">>

// "full": refracts the wallpaper, composited opaque in the shader (only for surfaces that are
// only ever over the wallpaper). "regular": may sit over windows, so no wallpaper and no
// refraction; tint, rim, specular, highlights and the lens ramp over the compositor's blur.
export type GlassMode = "full" | "regular"
export type GlassOptions = {
  mode?: GlassMode
  // "bar": the bar's pills and highlight rules (ws pip, date menu, CC well).
  // "surface": one panel/card (GlassSurface): generic rules, highlights on the items' own bounds.
  kind?: "bar" | "surface"
  radius?: number // corner radius of the shapes, logical px (default GLASS.radius: a capsule)
  itemRadius?: number // highlight corner radius on a surface (default: concentric with radius)
  // surface: widgets with one of these CSS classes are platters (static nested glass)
  platters?: Record<string, PlatterKind>
  // a press on the shape squishes and lights the whole shape. Default: only the bar's pills,
  // which are controls. A surface (a panel, popover, OSD, toast) never does: only its pressed
  // controls squish (their highlights). Opt in only for a surface that is itself one control.
  pressable?: boolean
  // a full-screen surface (the overview) appears at full strength: no lens ramp or droplet
  // growth while it opens. Re-rendering that much glass every frame during the compositor's
  // fade-in drops it to 30 fps; its own entry motion and the fade carry the open instead.
  snapIn?: boolean
  // surface: several shapes (GlassSurface `shapes`), each with its own highlights
  shaped?: boolean
  // surface: the mode can flip while it lives: in a popover the backdrop is loaded up front
  switches?: boolean
  rim?: boolean // surface: keep the preset's rim light (default: GLASS.surface.specular)
  params?: Params // shader params for this area, over the preset's and the surface's
  tintSpec?: TintSpec // surface: over GLASS.tint and the preset's
  shapeTints?: Record<string, TintSpec> // shaped: by shape class, over tintSpec
}

// Wallpaper luminance under a screen rect (logical px), from the bar's backdrop (the bar sits
// at the monitor's origin, so its area coordinates are screen coordinates); -1 = unknown.
// Regular glass uses it only as the hint for which ink to start from.
export function wallHint(r: Rect | null): number {
  if (wallSource) return wallSource(r)
  const a = glasses.find((g) => g.area?.hasBackdrop)?.area
  if (!a) return -1
  const m = (r && r.w > 0 && r.h > 0) ? r : { x: 0, y: 0, w: a.get_width(), h: 1080 }
  return a.measure_luminance(m.x, m.y, m.w, m.h)
}
// the flat menu bar has no glass to measure with: it answers from the wallpaper file (menubar/shade.ts)
let wallSource: typeof wallHint | null = null
export const setWallSource = (f: typeof wallHint) => (wallSource = f)
// a new wallpaper (the bar's backdrop reloaded): regular surfaces re-measure their hint
const backdropListeners = new Set<() => void>()
export const onBackdrop = (f: () => void) => (backdropListeners.add(f), () => backdropListeners.delete(f))
// the flat menu bar has no glass of its own to reload: it says so itself (menubar/shade.ts)
export const backdropChanged = () => backdropListeners.forEach((f) => f())

// the bar's exclusive zone: a NORMAL window anchored to the top starts below it
const topZone = (win: Gtk.Window) =>
  Gtk.Window.list_toplevels().find((t) => t !== win && t.name === "bar")?.get_height() ?? 0

// the bar on the same monitor as the menu host
const barOf = (host: Gtk.Window) => {
  const on = (host as Gtk.Window & Partial<Astal.Window>).gdkmonitor
  return Gtk.Window.list_toplevels().find((t) => t.name === "bar" && (t as Partial<Astal.Window>).gdkmonitor === on) as Gtk.Window | undefined
}

// The monitor a window is on. Many layer windows never name one (the desktop, the launcher): the
// compositor picks it, so ask their surface.
function monitorOf(win: Gtk.Window): Gdk.Monitor | null {
  const surface = win.get_surface()
  return (win as Gtk.Window & Partial<Astal.Window>).gdkmonitor ?? (surface && win.get_display().get_monitor_at_surface(surface)) ?? app.get_monitors()[0] ?? null
}

// Where a layer window sits on its monitor (logical px), from its anchors and margins.
// Assumes the only exclusive zone is the bar's, at the top (eDP-1).
function layerOrigin(win: Gtk.Window): { x: number; y: number } {
  const w = win as Gtk.Window & Partial<Astal.Window>
  const ml = w.marginLeft ?? 0, mt = w.marginTop ?? 0
  if (w.anchor === undefined) return { x: ml, y: mt }
  const A = Astal.WindowAnchor
  const geo = monitorOf(win)?.get_geometry()
  const mw = geo?.width ?? 0, mh = geo?.height ?? 0
  const has = (f: number) => (w.anchor! & f) !== 0
  const x = has(A.LEFT) ? ml : has(A.RIGHT) ? mw - win.get_width() - (w.marginRight ?? 0) : (mw - win.get_width()) / 2
  const y = has(A.TOP) && has(A.BOTTOM) ? mh - win.get_height() - (w.marginBottom ?? 0)
    : has(A.TOP) ? mt + (w.exclusivity === Astal.Exclusivity.NORMAL ? topZone(win) : 0) : has(A.BOTTOM) ? mh - win.get_height() - (w.marginBottom ?? 0) : (mh - win.get_height()) / 2
  return { x, y }
}

// Where a window's or popover's surface sits on its monitor. A popover is a popup: its
// position inside its parent's surface is known once the compositor has placed it.
function surfaceOrigin(native: Gtk.Widget): { x: number; y: number } {
  if (!(native instanceof Gtk.Popover)) return layerOrigin(native as Gtk.Window)
  const popup = native.get_surface() as unknown as Gdk.Popup | null
  const parent = native.get_parent()?.get_native() as unknown as Gtk.Widget | null | undefined
  const p = parent ? surfaceOrigin(parent) : { x: 0, y: 0 }
  return { x: p.x + (popup?.get_position_x() ?? 0), y: p.y + (popup?.get_position_y() ?? 0) }
}

export class BarGlass {
  area: GlassArea | null = null
  pills: Pill[] = []
  private tick = 0
  private lastFrame = 0
  private tintY = 1
  private preset: PresetName = GLASS.preset
  private overrides: Overrides = {}
  private variant = GLASS.variant
  private hidden = false
  private reload: (() => void) | null = null
  private monitor: unknown = null
  private highlights: Highlight[] = []
  private plain = false // identity: no highlights or energy
  private accent = { r: 1, g: 1, b: 1 }
  private wired = new Set<Gtk.Widget>()
  private ids = new Map<Gtk.Widget, number>()
  private hlQueued = false
  // reads the theme accent ($primary): Glass.Area only knows its own CSS colour
  probe = new Gtk.Box({ cssClasses: ["glass-accent"], canTarget: false })
  // and the old glass-off fill ($glass-panel): regular glass is never heavier than it
  private fillProbe = new Gtk.Box({ cssClasses: ["glass-fill"], canTarget: false })
  private fill = { v: 0.12, a: 0.62 } // sRGB-encoded grey, alpha
  // frame stats for the last animation (glass stats)
  frames: number[] = []
  // the last animation's frames: counter → when it reached the screen (µs, wp_presentation), glass stats.
  // GTK keeps only ~16 frames of timings, so they're read while the animation runs.
  private shown: { c: number; t: number }[] = []
  private gpu: number[] = []
  snaps = 0 // content-driven resizes (one render each), for glass stats
  causes: Record<string, number> = {} // what started animations, for glass stats
  probeResult: unknown = null
  cost: Record<string, { n: number; ms: number; max: number }> = {} // main-loop time spent here, glass stats
  private timed<T>(name: string, f: () => T): T {
    const t0 = GLib.get_monotonic_time()
    const r = f()
    const ms = (GLib.get_monotonic_time() - t0) / 1000
    const c = (this.cost[name] ??= { n: 0, ms: 0, max: 0 })
    c.n++
    c.ms += ms
    c.max = Math.max(c.max, ms)
    return r
  }

  private win!: Gtk.Window
  private popover: Gtk.Popover | null = null // the popover the area is in, if any
  private hosted = false // in the menu bar's full-screen host: a panel that moves like a popover, and nothing animates
  private judgedAt = "" // popover, hosted: the origin its shapes were last measured at
  private cleanup: (() => void)[] = [] // undone on unrealize
  readonly mode: GlassMode
  readonly kind: "bar" | "surface"
  readonly pressable: boolean
  private readonly snapIn: boolean
  private snapUntil = 0 // ms (monotonic): highlights appearing before this snap in too
  private radius: number
  private itemRadius: number | undefined
  private platters: [string, Platter][]
  private readonly shaped: boolean
  private readonly switches: boolean
  private readonly rim: boolean
  private readonly params: Params
  private readonly tintSpec: TintSpec
  private readonly shapeTints: Record<string, TintSpec>
  host: Gtk.Widget | null = null // surface: the widget that takes the press (popovers get their own events)

  constructor(private connector: string, opts: GlassOptions = {}) {
    this.mode = opts.mode ?? "full"
    this.kind = opts.kind ?? "bar"
    this.pressable = opts.pressable ?? this.kind === "bar"
    this.snapIn = opts.snapIn ?? false
    this.radius = opts.radius ?? GLASS.radius
    this.itemRadius = opts.itemRadius
    this.platters = Object.entries(opts.platters ?? {}).map(([c, k]) => [c, typeof k === "string" ? { tint: k } : k])
    this.shaped = opts.shaped ?? false
    this.switches = opts.switches ?? false
    this.rim = opts.rim ?? false
    this.params = opts.params ?? {}
    this.tintSpec = opts.tintSpec ?? {}
    this.shapeTints = opts.shapeTints ?? {}
    this.probe.append(this.fillProbe)
    if (!lib) return
    const area = new lib.Area({ debug: GLASS.debug, hexpand: true, vexpand: true, canTarget: false })
    area.add_css_class("glass-base")
    area.add_css_class("glass-area") // its CSS `color` is the tint colour
    this.area = area
    this.applyParams()
    area.connect("realize", () => {
      const err = area.get_error()
      if (err) {
        console.error(`glass: ${err.message}`)
        return
      }
      // the bar window realizes while JSX is still building it, before attach() runs
      this.win ??= area.get_root() as Gtk.Window
      const native = area.get_native() as unknown
      this.popover = native instanceof Gtk.Popover ? native : null
      this.hosted = this.win.name === "menubar-host"
      this.readColors()
      const clock = area.get_frame_clock()
      if (clock) {
        const id = clock.connect_after("layout", () => this.timed("layout", () => this.layout()))
        this.cleanup.push(() => clock.disconnect(id))
      }
      const popup = this.popover?.get_surface()
      if (popup) {
        const id = popup.connect("layout", () => this.timed("placed", () => this.placed()))
        // the fractional scale arrived: shapes held back appear, any already measured are redone
        const scaled = popup.connect("notify::scale", () => {
          this.judgedAt = ""
          clock?.request_phase(Gdk.FrameClockPhase.LAYOUT)
        })
        this.cleanup.push(() => [id, scaled].forEach((h) => popup.disconnect(h)))
      }
      const surface = this.hosted ? this.win.get_surface() : null
      if (surface) {
        const id = surface.connect("notify::scale", () => clock?.request_phase(Gdk.FrameClockPhase.LAYOUT))
        this.cleanup.push(() => surface.disconnect(id))
      }
      GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (this.layout(), GLib.SOURCE_REMOVE))
      // a popover (or a panel in the host) that flips modes needs both sources, whichever mode it realizes in
      const both = this.switches && (!!this.popover || this.hosted)
      if (this.mode === "full" || both) this.watch()
      if (this.mode === "regular" || both)
        this.cleanup.push(onBackdrop(() => {
          this.readColors()
          this.measureAll()
          this.push()
        }))
      if (this.pressable) this.watchPress()
    })
    area.connect("unrealize", () => {
      for (const f of this.cleanup.splice(0)) f()
    })
    // a popover's content is only realized when it first opens: a surface that can flip to full
    // loads its wallpaper as soon as it's in the window, so that first frame has it
    if (this.switches)
      area.connect("notify::root", () =>
        GLib.idle_add(GLib.PRIORITY_LOW, () => {
          const native = area.get_native() as unknown
          if (native instanceof Gtk.Popover) {
            this.popover = native
            this.win = area.get_root() as Gtk.Window
            this.watch()
          }
          return GLib.SOURCE_REMOVE
        }))
  }

  // the wallpaper of the monitor the area is on, reloaded when it changes (once per area)
  private watch() {
    if (this.reload) return
    const own = this.popover ? monitorOf(this.win)?.get_connector() : null
    const w = watchBackdrop(own ?? this.connector, (p) => this.loadBackdrop(p?.path ?? null))
    this.monitor = w.monitor // keep the file monitor alive
    this.reload = w.reload
  }

  // ---- inputs ----

  attach(win: Gtk.Window) {
    this.win = win
  }

  track(name: string, widget: Gtk.Widget, radius = this.radius) {
    // hidden until its ink is judged: before that its glyphs would wear the CSS default (white)
    widget.add_css_class("glass-pending")
    this.pills.push(this.newPill(name, widget, radius))
  }

  private newPill(name: string, widget: Gtk.Widget | null, radius = this.radius): Pill {
    return {
      name, widget, radius, shown: false, target: null, rect: null,
      lens: { from: 0, to: 0, t0: 0, value: 0 }, press: spring(0), pressed: 0, tint: 0, dim: 0, frost: 0, ink: "light", at: null,
      energy: ramp(0), items: [],
    }
  }

  // a surface's window went away (popover closed, layer hidden): forget it at once, so the
  // next show ramps the lens in from 0 again (the compositor fades the surface out itself)
  reset() {
    for (const p of this.pills) {
      p.widget?.add_css_class("glass-pending")
      p.shown = false
      p.target = null
      p.rect = null
      p.lens = { from: 0, to: 0, t0: 0, value: 0 }
      p.energy = ramp(0)
      p.press = spring(0)
      p.pressed = 0
    }
    // (a shape's toggle can change while its popover is closed: drop the highlight's ink too)
    if (this.shaped) for (const h of this.highlights) this.setInk(h.item, null)
    this.highlights = []
    this.push()
  }

  // regular ⇄ full while shown (the desktop cards go regular in edit mode, over windows)
  setMode(mode: GlassMode) {
    if (mode === this.mode || !this.area) return
    ;(this as { mode: GlassMode }).mode = mode
    // (not realized yet: realize starts the watch, when the area knows its monitor)
    if (mode === "full" && this.area.get_realized()) this.watch()
    this.applyParams()
    this.pushOrigin()
    this.measureAll()
    this.push()
  }

  private applyParams() {
    const a = this.area
    if (!a) return
    a.set_param("refract", this.mode === "full" ? 1 : 0)
    const surface = this.kind === "surface" && !this.rim ? { specular: GLASS.surface.specular } : {}
    for (const [k, v] of Object.entries({ ...GLASS.shader, ...PRESETS[this.preset].shader, ...surface, ...this.params, ...this.overrides }))
      if (k !== "tint" && !a.set_param(k, v as number)) console.warn(`glass: unknown param ${k}`)
  }

  private readColors() {
    const a = this.area
    if (!a) return
    const tint = a.get_color()
    this.tintY = luminance({ r: tint.red, g: tint.green, b: tint.blue })
    a.set_tint_color(tint.red, tint.green, tint.blue)
    const acc = this.probe.get_color()
    this.accent = { r: acc.red, g: acc.green, b: acc.blue }
    a.set_accent_color(acc.red, acc.green, acc.blue)
    const f = this.fillProbe.get_color()
    this.fill = { v: 0.2126 * f.red + 0.7152 * f.green + 0.0722 * f.blue, a: f.alpha }
  }

  private loadBackdrop(path: string | null) {
    const a = this.area
    if (!a) return
    try {
      if (path) a.load_backdrop(path)
      else a.clear_backdrop()
    } catch (e) {
      console.error(`glass: ${e}`)
      a.clear_backdrop()
    }
    this.readColors() // a new wallpaper comes with a new matugen theme
    this.measureAll()
    this.push()
    if (this.kind === "bar") for (const f of backdropListeners) f()
  }

  // adaptive tint for a pill's resting rect: measured once per wallpaper/layout, not per frame
  private measure(p: Pill) {
    this.timed("measure", () => this.measureNow(p))
  }
  private measureAll() {
    this.fused.clear()
    for (const p of this.pills) this.measure(p)
  }
  private toMeasure = new Set<Pill>()
  private measureLater(p: Pill) {
    if (this.toMeasure.size === 0)
      GLib.idle_add(GLib.PRIORITY_LOW, () => {
        const ps = [...this.toMeasure]
        this.toMeasure.clear()
        for (const q of ps) {
          this.measure(q)
          q.widget?.remove_css_class("glass-pending")
        }
        this.push()
        return GLib.SOURCE_REMOVE
      })
    this.toMeasure.add(p)
  }
  private measureNow(p: Pill) {
    const a = this.area
    if (!a || !p.target) return
    // the native measure samples at the last origin set, so set it first (a popover moves)
    if (this.popover || this.hosted) {
      this.pushOrigin()
      this.judgedAt = this.originKey()
    }
    Object.assign(p, this.judge(p.target, p.name))
    this.wear(p, p.ink)
    // a window's shape is judged where it is; a popover's first measure runs before it is
    // placed, so it stays hidden until the settled re-measure (measureLater's batch)
    if (!this.popover) p.widget?.remove_css_class("glass-pending")
  }

  // the only code that touches the ink classes
  private wear(p: Pill, ink: "light" | "dark") {
    if (p.worn === ink) return
    p.worn = ink
    p.widget?.remove_css_class(ink === "dark" ? "ink-light" : "ink-dark")
    p.widget?.add_css_class(`ink-${ink}`)
  }

  // a fused shape is judged over its whole rect, per member set, off the frame like a single pill
  private fused = new Map<string, { rect: Rect; look: Look }>()
  private fusing = new Set<string>()
  private fusedLook(key: string, rect: Rect): Look | undefined {
    const hit = this.fused.get(key)
    if (hit && sameRect(hit.rect, rect, 0.5)) return hit.look
    if (!this.fusing.has(key)) {
      this.fusing.add(key)
      const r = { ...rect }
      GLib.idle_add(GLib.PRIORITY_LOW, () => {
        this.fusing.delete(key)
        if (this.area) {
          this.timed("measure", () => this.fused.set(key, { rect: r, look: this.judge(r) }))
          this.push()
        }
        return GLib.SOURCE_REMOVE
      })
    }
    return hit?.look // stale beats the widest member's while the new one is measured
  }

  private judge(r: Rect, name = ""): Look { // a shape's name is "class:index"
    if (this.mode === "regular") return this.judgeRegular(r)
    const a = this.area!
    const tint = this.variant === "clear" ? GLASS.tint.clear : (PRESETS[this.preset].tint ?? GLASS.tint.regular)
    const spec = { contrast: GLASS.tint.contrast, worst: GLASS.tint.worst, flip: GLASS.tint.flip, lightWorst: GLASS.tint.lightWorst, ...tint, inkLight: GLASS.ink.light, inkDark: GLASS.ink.dark, tint: this.tintY, ...this.tintSpec, ...this.shapeTints[name.split(":")[0]] }
    const back = a.measure_luminance(r.x, r.y, r.w, r.h)
    // a busy backdrop (stripes, surf) is judged by its darkest and brightest tenth, not the mean
    // frost evens a busy backdrop out, pulling its worst parts toward the mean
    // in slices: a pill half over a checker is as hard to read there as one fully over it
    const n = Math.max(1, Math.round(r.w / 60))
    let detail = -1
    for (let i = 0; i < n; i++) detail = Math.max(detail, a.measure_detail(r.x + (r.w * i) / n, r.y, r.w / n, r.h))
    const busy = busyFrost(detail, GLASS.busy)
    const even = (y: number) => y + (back - y) * busy.evens
    const dark = even(a.measure_quantile(r.x, r.y, r.w, r.h, 0.1))
    const bright = even(a.measure_quantile(r.x, r.y, r.w, r.h, 0.9))
    const t = back < 0 ? { ink: "light" as const, tint: spec.base, dim: 0 } : lightGlass(back, spec, dark, bright)
    return {
      ink: t.ink,
      tint: this.overrides.tint ?? t.tint,
      dim: this.overrides.tint !== undefined ? 0 : t.dim,
      frost: this.overrides.frost !== undefined ? 0 : busy.frost,
    }
  }

  // over windows: the hint is the wallpaper under the surface's window (best effort; a popover
  // reads under its own shapes); the body matches the old fill
  private judgeRegular(r: Rect): Look {
    const o = this.win ? this.origin(false) : null
    const hint = wallHint(o ? { x: o.x + r.x, y: o.y + r.y, w: r.w, h: r.h } : null)
    const t = regularGlass(hint < 0 ? GLASS.surface.hint : hint, this.fill, GLASS.ink)
    return { ink: t.ink, tint: this.overrides.tint ?? t.tint, dim: this.overrides.tint !== undefined ? 0 : t.dim, frost: 0 }
  }

  // ---- layout: runs after GTK allocated, only on frames where GTK relayouts anyway ----

  // the area's position on the monitor (logical px). `inWindow` false: a window's own position
  // will do (regular glass's ink hint); a popover's is always exact.
  private origin(inWindow = true): { x: number; y: number } {
    const pop = this.popover
    const native: Gtk.Widget = pop ?? this.win
    const at = surfaceOrigin(native)
    if (!pop && !this.hosted && !inWindow) return at
    const [, o] = this.area!.compute_point(native, new Graphene.Point({ x: 0, y: 0 }))
    // surface coords = widget coords + the surface transform (a popover's margin and shadow)
    const [tx, ty] = pop ? pop.get_surface_transform() : [0, 0]
    return { x: at.x + tx + o.x, y: at.y + ty + o.y }
  }

  private originKey() {
    const o = this.origin()
    return `${o.x},${o.y}`
  }

  // where the area sits on the monitor: only full glass samples the wallpaper by it. Regular
  // glass never reads it, and a transformed ancestor (the overview's zoom) moves it every frame,
  // which would re-render a full-screen surface each frame for nothing.
  private pushOrigin() {
    const a = this.area
    if (!a || this.mode !== "full" || !this.win) return
    const o = this.origin()
    a.set_origin(o.x, o.y)
  }

  // the popup surface was laid out: only now is a popover's position known
  private placed() {
    if (!this.area?.get_mapped()) return
    if (this.originKey() === this.judgedAt) return
    this.pushOrigin()
    this.measureAll()
    this.refreshHighlights()
  }

  // A new popup is drawn at the integer scale (2 for 1.5) until the compositor sends the
  // fractional one. The shader finds the wallpaper by that scale, so full glass would sample past
  // its edge (black): no shapes, and nothing measured, until it matches the parent window's.
  private unscaled() {
    if (!(this.popover || this.hosted) || this.mode !== "full") return false
    const own = (this.popover ?? this.win).get_surface()
    const parent = this.popover ? this.win.get_surface() : barOf(this.win)?.get_surface()
    return !!own && !!parent && own.get_scale() !== parent.get_scale()
  }

  private layout() {
    const a = this.area
    // (a popover shares its window's frame clock, a panel its host's: nothing to do while it's closed)
    const floats = !!this.popover || this.hosted
    if (!a || (floats && (!a.get_mapped() || this.unscaled()))) return
    this.pushOrigin()
    // a popover (or an area within it) that moved keeps its shapes' rects but not what's under them
    if (floats && this.originKey() !== this.judgedAt) for (const p of this.pills) this.measureLater(p)

    let moved = false
    for (const p of this.pills) {
      if (!p.widget) continue
      const vis = p.widget.get_mapped() && p.widget.get_width() > 0
      if (!vis) {
        if (p.shown) moved = this.hide(p) || moved
        continue
      }
      const [ok, b] = p.widget.compute_bounds(a)
      if (!ok) continue
      const r = { x: b.get_x(), y: b.get_y(), w: b.get_width(), h: b.get_height() }
      if (!p.shown) {
        this.show(p, r)
        moved = true
      } else if (!p.target || !sameRect(p.target, r)) {
        // content resized a resting pill (a title, a clock digit): snap, one render. The label
        // itself jumps, so a morph would only lag behind it, and a page that keeps retitling
        // itself would keep the frame clock running. Springs are for split/merge/appear.
        const resting = p.rect && p.target && sameRect(p.target, rectOf(p)!)
        p.target = r
        if (resting) {
          p.rect = toRect(r)
          this.snaps++
        }
        // the backdrop under it changed: re-measured after this frame, never inside it
        this.measureLater(p)
        if (resting) this.push()
        else moved = true
      }
    }
    if (moved) {
      // a panel is whole in its first frame: its toggles' highlights can't wait for the idle scan
      if (this.hosted) this.scan()
      this.animate("layout")
    }
    this.scanLater()
    // a surface's rows move with its scroll: their highlights follow in this same frame (an
    // idle refresh would paint them one frame behind the content)
    if (this.kind === "surface") this.refreshHighlights()
    else this.queueHighlights()
  }

  // the item walk is off the frame: buttons come and go rarely (workspaces, tray), and a
  // highlight a frame late is invisible next to a dropped frame
  private scanQueued = false
  private scanLater() {
    if (this.scanQueued) return
    this.scanQueued = true
    GLib.idle_add(GLib.PRIORITY_LOW, () => {
      this.scanQueued = false
      this.timed("scan", () => this.scan())
      // (a surface's bounds are fresh here, after its layout: queueing would ask for another
      // layout, which scans again, every frame)
      if (this.kind === "surface") this.refreshHighlights()
      else this.queueHighlights()
      return GLib.SOURCE_REMOVE
    })
  }

  // ---- highlights: active / hover / open states as nested glass ----

  // each pill's buttons, wired once to whatever changes their state
  private scan() {
    const seen = new Set<Gtk.Widget>()
    const wire = (w: Gtk.Widget, sig: string) => {
      seen.add(w)
      if (!this.wired.has(w)) (w as unknown as { connect(s: string, f: () => void): number }).connect(sig, () => this.queueHighlights())
    }
    for (const p of this.pills) {
      if (!p.widget) continue
      const items: Item[] = []
      const walk = (w: Gtk.Widget, menu: Gtk.MenuButton | null) => {
        if (w instanceof Gtk.Popover) return
        if (w instanceof Gtk.MenuButton) {
          menu = w
          wire(w, "notify::css-classes")
          const pop = w.get_popover()
          if (pop) wire(pop, "notify::visible")
        }
        // a platter can also be an item (a tile: its on / hover state goes over it)
        const platter = this.platters.find(([c]) => w.has_css_class(c))?.[1]
        if (platter) {
          items.push({ button: w, menu: null, platter })
          if (!this.wired.has(w)) w.connect("notify::css-classes", () => this.queueHighlights())
          seen.add(w)
        }
        // solid controls (switches, a play button) keep their CSS fill and get no highlight
        if (w.has_css_class("glass-solid")) {
          // (still walked: nothing inside one is an item)
        } else if (w instanceof Gtk.Button || (this.kind === "surface" && (w instanceof Gtk.ListBoxRow || w instanceof Gtk.FlowBoxChild || w.has_css_class("glass-item")))) {
          items.push({ button: w, menu })
          if (!this.wired.has(w)) (w as Gtk.Widget).connect("notify::css-classes", () => this.queueHighlights())
          wire(w, "state-flags-changed")
        }
        for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c, menu)
      }
      walk(p.widget, null)
      p.items = items
    }
    this.wired = seen
  }

  private queueHighlights() {
    if (this.hlQueued || !this.area) return
    // a surface reads its items' bounds after GTK's next allocation (layout() refreshes them):
    // a selection that also scrolls its list would otherwise aim at the row's pre-scroll spot
    const clock = this.kind === "surface" ? this.area.get_frame_clock() : null
    if (clock) return clock.request_phase(Gdk.FrameClockPhase.LAYOUT)
    this.hlQueued = true
    GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
      this.hlQueued = false
      this.timed("highlights", () => this.refreshHighlights())
      return GLib.SOURCE_REMOVE
    })
  }

  private id(w: Gtk.Widget) {
    if (!this.ids.has(w)) this.ids.set(w, this.ids.size)
    return this.ids.get(w)!
  }

  // what each item's state asks for right now
  private wanted() {
    if (this.kind === "surface") return this.wantedSurface()
    const a = this.area!
    const H = GLASS.highlight
    const want = new Map<string, { item: Gtk.Widget; pill: Pill; rect: Rect; accent: boolean; alpha: number; energy: number }>()
    const bounds = (w: Gtk.Widget): Rect | null => {
      const [ok, b] = w.compute_bounds(a)
      return ok ? { x: b.get_x(), y: b.get_y(), w: b.get_width(), h: b.get_height() } : null
    }
    for (const p of this.pills) {
      let open = 0
      if (!p.shown || !p.target) {
        rampTo(p.energy, 0)
        continue
      }
      for (const { button: b, menu: m } of p.items) {
        if (!b.get_mapped() || !b.get_visible()) continue
        const flags = b.get_state_flags()
        const hover = (flags & Gtk.StateFlags.PRELIGHT) !== 0
        const press = (flags & Gtk.StateFlags.ACTIVE) !== 0 ? H.press : 0
        const shown = !!m && ((m.get_popover()?.get_visible() ?? false) || m.has_css_class("open"))
        const r = bounds(b)
        if (!r) continue
        const item = (alpha: number) => ({ item: b, pill: p, rect: highlightRect("item", r, p.target!, H.inset, 0), accent: false, alpha, energy: 0 })
        if (b.has_css_class("ws-btn")) {
          const pip = b.has_css_class("active") ? b.get_first_child() : null
          const pr = pip && bounds(pip)
          if (pr) want.set("ws", { item: b, pill: p, rect: highlightRect("pip", pr, p.target, H.inset, H.pipGrow), accent: true, alpha: H.active, energy: 0 })
        } else if (m?.has_css_class("datemenu")) {
          // the clock pill is the date menu: open, the whole pill energizes
          if (shown) open = 1
          else if (hover) want.set("hover", item(H.hover + press))
        } else if (m?.has_css_class("cc-btn")) {
          // the Control Center pill rests on a faint well; open, it energizes
          want.set("cc", { ...item(H.anchor + (hover ? H.hover / 2 : 0) + press), energy: shown ? 1 : 0 })
        } else if (b.has_css_class("on")) {
          want.set(`on:${this.id(b)}`, { ...item(H.on + press), accent: true })
        } else if (shown) {
          want.set("open", item(H.open + press))
        } else if (hover) {
          want.set("hover", item(H.hover + press))
        }
      }
      rampTo(p.energy, open)
    }
    return want
  }

  // a surface's items: generic rules (glassModel itemHighlight). Hover, open and the selected
  // row are one droplet each (per shape), travelling between items; toggles that are on, and
  // selected `.glass-keep` rows, are their own.
  private wantedSurface() {
    const H = { ...GLASS.highlight, selected: GLASS.surface.selected }
    type Want = { item: Gtk.Widget; pill: Pill; rect: Rect; radius: number; accent: boolean; alpha: number; energy: number; platter?: boolean }
    const want = new Map<string, Want>()
    for (const p of this.pills) {
      rampTo(p.energy, 0)
      if (!p.shown || !p.target) continue
      for (const { button: b, menu: m, platter: pl } of p.items) {
        if (!b.get_mapped() || !b.get_visible()) continue
        if (pl) {
          const rect = this.surfaceRect(b, p.target)
          if (!rect) continue
          const radius = Math.min(pl.radius ?? this.itemRadius ?? nestedRadius(p.radius, H.inset, rect), Math.min(rect.w, rect.h) / 2)
          // an ink platter that is on (the Wi-Fi / Bluetooth halves) turns accent
          const accent = pl.tint === "accent" || b.has_css_class("on")
          want.set(`pl:${this.id(b)}`, { item: b, pill: p, rect, radius, accent, alpha: accent ? GLASS.surface.platterAccent : GLASS.surface.platter, energy: 0, platter: true })
          continue
        }
        const flags = b.get_state_flags()
        const open = !!m && ((m.get_popover()?.get_visible() ?? false) || m.has_css_class("open"))
        // a list row (`.glass-item`, the launcher family) is selection-only: hovering it selects
        // it, so the selection droplet is the hover too, never a second one
        const rowItem = b.has_css_class("glass-item")
        const hl = itemHighlight({
          on: b.has_css_class("on") || (!m && b instanceof Gtk.ToggleButton && (flags & Gtk.StateFlags.CHECKED) !== 0),
          open,
          selected: (flags & Gtk.StateFlags.SELECTED) !== 0 || b.has_css_class("selected"),
          hover: !rowItem && (flags & Gtk.StateFlags.PRELIGHT) !== 0,
          pressed: !rowItem && (flags & Gtk.StateFlags.ACTIVE) !== 0,
        }, H)
        if (!hl) continue
        const rect = this.surfaceRect(b, p.target)
        if (!rect) continue
        // a shape that is itself the control (a round toggle) is concentric with its own glass
        const own = this.shaped && b === p.widget ? undefined : this.itemRadius
        const radius = Math.min(own ?? nestedRadius(p.radius, H.inset, rect), Math.min(rect.w, rect.h) / 2)
        // one droplet per state and shape: it never travels through the gap between shapes
        // `.glass-keep`: its selection is a state of its own (a connected device), like `on`
        const kept = hl.kind === "on" || (hl.kind === "selected" && b.has_css_class("glass-keep"))
        const key = kept ? `${hl.kind}:${this.id(b)}` : this.shaped ? `${hl.kind}:${p.name}` : hl.kind
        // hover under the selection or an open menu is the same item: one highlight is enough
        if (hl.kind === "hover" && [...want.values()].some((x) => x.item === b && !x.platter)) continue
        want.set(key, { item: b, pill: p, rect, radius, accent: hl.accent, alpha: hl.alpha, energy: hl.kind === "open" ? 1 : 0 })
      }
    }
    return want
  }

  // an item's highlight rect on a surface: its bounds inside the surface, and inside the
  // scrolled viewport it's in (a card scrolled out of the list has no glass)
  private surfaceRect(b: Gtk.Widget, pill: Rect): Rect | null {
    const a = this.area!
    const [ok, bb] = b.compute_bounds(a)
    if (!ok) return null
    let r = surfaceHighlightRect({ x: bb.get_x(), y: bb.get_y(), w: bb.get_width(), h: bb.get_height() }, pill, GLASS.highlight.inset)
    const sw = b.get_ancestor(Gtk.ScrolledWindow.$gtype)
    if (sw) {
      const [vok, vb] = sw.compute_bounds(a)
      if (vok) r = surfaceHighlightRect(r, { x: vb.get_x(), y: vb.get_y(), w: vb.get_width(), h: vb.get_height() }, 0)
    }
    return r.w > 0 && r.h > 0 ? r : null
  }

  private refreshHighlights() {
    const a = this.area
    if (!a) return
    // a list rebuilt its rows (a search re-rendered): rescan now, or the selection would fade
    // out for the frame between the old rows going and the idle scan finding the new ones
    if (this.kind === "surface" && this.pills.some((p) => p.items.some((i) => !i.button.get_root()))) this.scan()
    const want = this.wanted()
    let moved = false
    const pressed = this.pressedControls()
    for (const [key, w] of want) {
      let h = this.highlights.find((x) => x.key === key)
      if (!h) {
        // appears: grows out of its own centre as the lens ramps in
        // (a platter only ramps in where it is: cards don't all grow at once)
        const c = w.rect
        const platter = !!(w as { platter?: boolean }).platter
        const opening = GLib.get_monotonic_time() / 1000 < this.snapUntil // snapIn: no growth
        const snap = platter || opening
        const seed = snap ? c : { x: c.x + c.w * 0.25, y: c.y + c.h * 0.25, w: c.w * 0.5, h: c.h * 0.5 }
        h = { key, item: w.item, radius: (w as { radius?: number }).radius ?? GLASS.radius, pill: w.pill, accent: w.accent, alpha: w.alpha, target: w.rect, edges: edgesOf(seed), moving: !snap, lens: ramp(opening ? 1 : 0), energy: ramp(0), ink: null, platter, press: spring(0), pressed: 0 }
        this.highlights.push(h)
        moved = true
      } else if (!sameRect(h.target, w.rect)) {
        // a new item: the droplet travels there. The same item moved (layout): snap, unless
        // it's already on its way (the workspace pip still growing into place)
        if (!h.platter && (h.item !== w.item || h.moving || h.lens.to === 0)) moved = true
        else h.edges = edgesOf(w.rect)
        h.target = w.rect
      }
      if (h.lens.to !== 1 || h.energy.to !== w.energy || h.alpha !== w.alpha) moved = true
      h.item = w.item
      h.radius = (w as { radius?: number }).radius ?? GLASS.radius
      h.pill = w.pill
      h.accent = w.accent
      h.alpha = w.alpha
      if (this.pressItem(h, pressed)) moved = true
      rampTo(h.lens, 1)
      rampTo(h.energy, w.energy)
      this.inkFor(h)
    }
    for (const h of this.highlights)
      if (!want.has(h.key) && h.lens.to !== 0) {
        rampTo(h.lens, 0)
        rampTo(h.energy, 0)
        if (!h.platter || h.accent) this.setInk(h.item, null)
        // gathers back into its centre as it goes (a platter just fades where it is)
        const t = h.target
        if (!h.platter) h.target = { x: t.x + t.w * 0.25, y: t.y + t.h * 0.25, w: t.w * 0.5, h: t.h * 0.5 }
        moved = true
      }
    if (moved || this.pills.some((p) => p.energy.value !== p.energy.to)) this.animate("highlight")
    else this.push()
  }

  // content on an accent highlight reads against the highlight, not the pill
  private inkFor(h: Highlight) {
    const a = this.area!
    // (an ink platter leaves the ink of its item's own state highlight alone)
    if (!h.accent) return h.platter ? undefined : this.setInk(h.item, null)
    const r = h.target
    // (regular glass never reads the wallpaper, even one kept from when it was full)
    const back = this.mode === "full" ? a.measure_luminance(r.x, r.y, r.w, r.h) : -1
    const res = highlightInk(back < 0 ? 0 : back, luminance(this.accent), h.alpha, GLASS.ink, GLASS.tint.contrast)
    h.alpha = res.alpha
    h.ink = res.ink
    this.setInk(h.item, res.ink)
  }

  private setInk(w: Gtk.Widget, ink: "light" | "dark" | null) {
    for (const k of ["light", "dark"]) if (k !== ink) w.remove_css_class(`hl-ink-${k}`)
    if (ink) w.add_css_class(`hl-ink-${ink}`)
  }

  private show(p: Pill, r: Rect) {
    p.shown = true
    p.target = r
    // a pill that splits off another starts inside it, as one droplet
    const src = this.pills.find((q) => q.name === SPLITS_FROM[p.name] && q.shown && q.rect)
    // shown again while still flowing back: turn around from where it is
    if (!(p.merging && p.rect)) p.rect = toRect(src?.target ? core(src.target) : r)
    p.merging = false
    if (this.snapIn) {
      p.lens = ramp(1)
      this.snapUntil = GLib.get_monotonic_time() / 1000 + MOTION.enter
    } else this.ramp(p, 1)
    this.measure(p)
    if (this.popover) this.measureLater(p) // the settled judgement lifts `glass-pending`
  }

  private hide(p: Pill) {
    p.shown = false
    const src = this.pills.find((q) => q.name === SPLITS_FROM[p.name] && q.shown && q.target)
    if (src?.target) {
      // flow back into the source as a droplet: keep the lens, drop it once it has arrived
      p.target = core(src.target)
      p.merging = true
    } else this.ramp(p, 0)
    return true
  }

  private ramp(p: Pill, to: number) {
    p.lens = { from: p.lens.value, to, t0: -1, value: p.lens.value }
  }

  // ---- press squish ----

  // a surface's control: its highlight follows the widget's :active (a tap still squishes for
  // MOTION.fast). Returns whether it changed. The bar's highlights ride their pill's squish.
  private pressItem(h: Highlight, pressed: Set<Gtk.Widget>): boolean {
    if (this.kind !== "surface" || this.hosted) return false
    const down = pressed.has(h.item)
    if (down && h.pressed <= 0) h.pressed = GLib.get_monotonic_time() / 1000
    else if (!down && h.pressed > 0) h.pressed = -h.pressed
    else return false
    return true
  }

  // the control under the press: GTK sets :active on the whole ancestor chain of the pressed
  // widget, so only the innermost active control counts. Containers (cards, groups, the panel)
  // never do: a platter squishes only when it is itself a button / row / tile.
  private pressedControls(): Set<Gtk.Widget> {
    const active = new Set<Gtk.Widget>()
    if (this.kind !== "surface") return active
    for (const p of this.pills)
      for (const { button: b, platter } of p.items)
        if (!platter && (b.get_state_flags() & Gtk.StateFlags.ACTIVE) !== 0) active.add(b)
    for (const b of [...active])
      for (let w = b.get_parent(); w; w = w.get_parent()) active.delete(w)
    return active
  }

  private stepPress(h: { press: Spring; pressed: number }, now: number, dt: number): boolean {
    if (h.pressed < 0 && now + h.pressed >= MOTION.fast) h.pressed = 0
    const want = h.pressed !== 0 ? 1 : 0
    if (this.hosted || !animationsOn() || atRest(h.press, want, 1e-3)) {
      h.press = spring(want)
      return h.pressed < 0
    }
    h.press = stepSpring(h.press, want, dt, GLASS.motion.pressResponse, GLASS.motion.damping)
    return true
  }

  private squish(): number {
    return this.overrides.squish ?? this.params.squish ?? (PRESETS[this.preset].shader as { squish?: number }).squish ?? GLASS.shader.squish
  }

  private watchPress() {
    const legacy = new Gtk.EventControllerLegacy({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
    legacy.connect("event", (_c, ev: Gdk.Event) => {
      const t = ev.get_event_type()
      if (t === Gdk.EventType.BUTTON_PRESS || t === Gdk.EventType.TOUCH_BEGIN) {
        const [, x, y] = ev.get_position()
        const host = this.host ?? this.win
        const hit = this.pills.find((p) => {
          if (!p.widget || !p.shown) return false
          const [ok, b] = p.widget.compute_bounds(host)
          return ok && x >= b.get_x() && x < b.get_x() + b.get_width() && y >= b.get_y() && y < b.get_y() + b.get_height()
        })
        if (hit) {
          const [, q] = host.compute_point(this.area!, new Graphene.Point({ x, y }))
          this.pressDown(hit, { x: q.x, y: q.y })
        }
      } else if (
        t === Gdk.EventType.BUTTON_RELEASE || t === Gdk.EventType.TOUCH_END ||
        t === Gdk.EventType.TOUCH_CANCEL || t === Gdk.EventType.LEAVE_NOTIFY
      ) {
        this.pressUp()
      }
      return false
    })
    ;(this.host ?? this.win).add_controller(legacy)
  }

  private pressDown(p: Pill, at?: { x: number; y: number }) {
    const r = p.target
    p.at = at ?? (r ? { x: r.x + r.w / 2, y: r.y + r.h / 2 } : null)
    p.pressed = GLib.get_monotonic_time() / 1000
    this.animate("press")
  }

  private pressUp() {
    let any = false
    for (const p of this.pills)
      if (p.pressed > 0) {
        p.pressed = -p.pressed // released; stays down ≥ MOTION.fast
        any = true
      }
    if (any) this.animate("release")
  }

  // ---- animation ----

  private animate(cause: string) {
    this.causes[cause] = (this.causes[cause] ?? 0) + 1
    const a = this.area
    if (!a || this.tick) return
    if (this.hosted) {
      // everything lands at once, in the frame that is being laid out
      this.step(GLib.get_monotonic_time() / 1000, 0)
      return this.push()
    }
    this.lastFrame = 0
    this.frames = []
    this.shown = []
    this.gpu = []
    this.tick = a.add_tick_callback((_w, clock) => {
      const now = clock.get_frame_time() / 1000
      // the first frame after an idle clock is stamped "now", not on a vblank, so the next
      // interval reads up to two refreshes although nothing was dropped (presentation times
      // stay 16.7 ms apart). Step that one by a single refresh, or the springs skip a frame.
      const refresh = clock.get_refresh_info(clock.get_frame_time())[0] / 1000 || 1000 / 60
      const dt = this.lastFrame && this.frames.length ? now - this.lastFrame : refresh
      if (this.lastFrame) this.frames.push(dt)
      if (this.lastFrame) this.gpu.push(a.gpuUs) // the previous frame's draw (GLASS_TIME=1)
      this.shown.push({ c: clock.get_frame_counter(), t: 0 })
      this.resolveShown(clock)
      this.lastFrame = now
      const busy = this.timed("step", () => this.step(now, dt))
      this.timed("push", () => this.push())
      if (!busy) {
        this.tick = 0
        return GLib.SOURCE_REMOVE
      }
      return GLib.SOURCE_CONTINUE
    })
  }

  private resolveShown(clock: Gdk.FrameClock) {
    for (const x of this.shown)
      if (!x.t) {
        const t = clock.get_timings(x.c)
        if (t?.get_complete()) x.t = t.get_presentation_time()
      }
  }

  // advances every pill; returns whether anything is still moving
  private step(now: number, dt: number): boolean {
    const { morphResponse, pressResponse, damping, lensIn } = GLASS.motion
    const still = this.hosted || !animationsOn() // land on every target at once
    let busy = false
    for (const p of this.pills) {
      if (p.rect && p.target) {
        for (const k of ["x", "y", "w", "h"] as const) {
          const s = p.rect[k]
          if (still || atRest(s, p.target[k])) {
            p.rect[k] = { x: p.target[k], v: 0 }
          } else {
            p.rect[k] = stepSpring(s, p.target[k], dt, morphResponse, damping)
            busy = true
          }
        }
      }
      // press: down while held; a quick tap still squishes for MOTION.fast
      // (pressed < 0: released at -pressed; held until MOTION.fast after the press began)
      if (p.pressed < 0 && now + p.pressed >= MOTION.fast) p.pressed = 0
      const want = p.pressed !== 0 ? 1 : 0
      if (still || atRest(p.press, want, 1e-3)) p.press = spring(want)
      else {
        p.press = stepSpring(p.press, want, dt, pressResponse, damping)
        busy = true
      }
      if (p.pressed < 0) busy = true // a tap waiting out its minimum squish

      const l = p.lens
      if (l.value !== l.to) {
        if (l.t0 < 0) l.t0 = now
        const k = still ? 1 : Math.min(1, (now - l.t0) / lensIn)
        l.value = l.from + (l.to - l.from) * EASE.out(k)
        if (k >= 1) l.value = l.to
        busy = true
      }
    }
    const stepRamp = (r: Ramp) => {
      if (r.value === r.to) return false
      if (r.t0 < 0) r.t0 = now
      const k = still ? 1 : Math.min(1, (now - r.t0) / lensIn)
      r.value = k >= 1 ? r.to : r.from + (r.to - r.from) * EASE.out(k)
      return true
    }
    for (const p of this.pills) busy = stepRamp(p.energy) || busy
    const { dropLead, dropTrail } = GLASS.motion
    for (const h of this.highlights) {
      const d = still ? { edges: edgesOf(h.target), moving: false } : stepDroplet(h.edges, h.target, dt, dropLead, dropTrail)
      h.edges = d.edges
      h.moving = d.moving
      const l = stepRamp(h.lens)
      const e = stepRamp(h.energy)
      busy = this.stepPress(h, now, dt) || l || e || d.moving || busy
    }
    this.highlights = this.highlights.filter((h) => h.lens.to !== 0 || h.lens.value > 0)

    // a pill that has flowed back into its source is gone
    for (const p of this.pills)
      if (p.merging && p.target && sameRect(rectOf(p)!, p.target)) {
        p.merging = false
        p.lens = { from: 0, to: 0, t0: 0, value: 0 }
      }
    // ghosts that are gone are dropped
    this.pills = this.pills.filter((p) => p.widget || p.shown || p.merging || p.lens.value > 0)
    return busy
  }

  private push() {
    const a = this.area
    if (!a) return
    let live = this.hidden ? [] : this.pills.filter((p) => p.rect && (p.shown || p.merging || p.lens.value > 0))
    // past the shader's shapes, ones still fading out make room for shown ones
    if (this.kind === "surface") live = capShapes(live, MAX_SHAPES, (p) => p.shown)
    // one shape per fused group (bar pills that touch): never a partial neck. A pill that is
    // flowing (split/merge, not yet at its target) stays its own shape so the droplet still moves.
    const rects = live.map((p) => rectOf(p)!)
    const solo = live.map((p) => !!p.merging || !p.shown || !p.target || !sameRect(p.target, rectOf(p)!))
    const groups = this.kind === "bar" ? joinShapes(rects, GLASS.shader.merge, solo) : rects.map((rect, i) => ({ rect, members: [i] }))
    const inks = new Map<Pill, "light" | "dark">()
    groups.forEach((g, i) => {
      const ms = g.members.map((k) => live[k])
      const w = ms.reduce((m, p) => (rectOf(p)!.w > rectOf(m)!.w ? p : m))
      const pr = ms.reduce((m, p) => (p.press.x > m.press.x ? p : m))
      const look: Look = (ms.length > 1 && this.fusedLook(ms.map((p) => p.name).join("+"), g.rect)) || w
      for (const p of ms) inks.set(p, look.ink)
      const r = g.rect
      a.set_shape(i, r.x, r.y, r.w, r.h, w.radius, pr.press.x, w.lens.value, look.tint, look.dim)
      a.set_shape_extra(i, look.frost, this.plain ? 0 : Math.max(...ms.map((p) => p.energy.value)))
      a.set_glow(i, pr.at ? Math.max(0, pr.press.x) : 0, pr.at?.x ?? 0, pr.at?.y ?? 0)
    })
    a.set_shape_count(groups.length)
    for (const p of this.pills) this.wear(p, inks.get(p) ?? p.ink)
    // states first: past the shader's 24, platters go before a hover does
    const hls = this.hidden || this.plain ? [] : this.highlights.filter((h) => h.pill.shown && h.lens.value > 0)
      .sort((x, y) => +x.platter - +y.platter).slice(0, 24)
    hls.forEach((h, i) => {
      // stretched on its way, the droplet thins a little
      let r = dropletShape(rectOfEdges(h.edges), h.target.w)
      // a pressed control squishes on its own, kept inside its surface
      if (h.press.x > 0 && h.pill.target) {
        const t = h.pill.target, i = GLASS.highlight.inset
        // inside the card / group around it (a segment in its group), else the surface
        const around = h.platter ? null : this.highlights.find((x) => x.platter && x.item !== h.item && h.item.is_ancestor(x.item))
        const o = around?.target, j = i / 2 // within a group: off its rim, half the rest inset
        r = squishRect(r, h.press.x, this.squish(), o ? { x: o.x + j, y: o.y + j, w: o.w - 2 * j, h: o.h - 2 * j } : { x: t.x + i, y: t.y + i, w: t.w - 2 * i, h: t.h - 2 * i })
      }
      const ink = (h.pill.worn ?? h.pill.ink) === "light" ? 1 : 0
      const c = h.accent ? this.accent : { r: ink, g: ink, b: ink }
      a.set_highlight(i, r.x, r.y, r.w, r.h, h.radius, h.alpha, h.lens.value, h.energy.value, c.r, c.g, c.b)
      a.set_highlight_platter(i, h.platter)
    })
    a.set_highlight_count(hls.length)
  }

  // ---- debug requests: `ags request glass <cmd>` ----

  request(args: string[]): string {
    const a = this.area
    if (!a) return "glass unavailable (regular material)"
    const [cmd, ...rest] = args
    switch (cmd) {
      case "identity":
        // no optics at all: a capture must equal the bare wallpaper
        this.overrides = { thickness: 0, specular: 0, shadow: 0, "edge-shade": 0, chroma: 0, squish: 0, frost: 0, glow: 0, saturation: 1, tint: 0 }
        this.plain = true
        break
      case "reset":
        this.overrides = {}
        this.plain = false
        break
      case "param": {
        const [k, v] = rest
        if (k === "tint") this.overrides.tint = +v
        else (this.overrides as Record<string, number>)[k] = +v
        break
      }
      case "preset": {
        if (!(rest[0] in PRESETS)) return `presets: ${Object.keys(PRESETS).join(" | ")}`
        this.preset = rest[0] as PresetName
        this.overrides = {}
        this.plain = false
        break
      }
      case "variant":
        this.variant = rest[0] === "clear" ? "clear" : "regular"
        break
      case "hide": // glass gone, bar stays (keeps its exclusive zone): the reference capture
        this.hidden = true
        break
      case "show":
        this.hidden = false
        break
      case "content": // content on|off: hide labels/icons so a capture shows only glass + wallpaper
        rest[0] === "off" ? this.win.add_css_class("glass-nocontent") : this.win.remove_css_class("glass-nocontent")
        return "ok"
      case "reload":
        this.reload?.()
        return "reloading"
      case "press": {
        const p = this.pills.find((q) => q.name === (rest[0] ?? "clock"))
        if (!p) return "no such pill"
        this.pressDown(p)
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.enter, () => (this.pressUp(), GLib.SOURCE_REMOVE))
        return "ok"
      }
      case "split": {
        // a ghost droplet splits off a pill, holds, and merges back
        const src = this.pills.find((q) => q.name === (rest[0] ?? "clock") && q.target)
        if (!src?.target) return "no such pill"
        const g = this.newPill("ghost", null)
        const s = src.target
        g.shown = true
        g.rect = toRect(core(s))
        g.target = { x: s.x + s.w + 10, y: s.y, w: Math.min(s.w, 90), h: s.h }
        g.tint = src.tint
        g.dim = src.dim
        g.frost = src.frost
        this.ramp(g, 1)
        this.pills.push(g)
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, MOTION.enter * 4, () => {
          g.shown = false
          g.target = core(s)
          g.merging = true
          this.animate("request")
          return GLib.SOURCE_REMOVE
        })
        this.animate("request")
        return "ok"
      }
      case "ghost": {
        // ghost <dx> [pill]: a still copy of a pill shifted by dx (merge tuning); ghost off removes it
        this.pills = this.pills.filter((q) => q.name !== "still")
        if (rest[0] !== "off") {
          const src = this.pills.find((q) => q.name === (rest[1] ?? "clock") && q.target)
          if (!src?.target) return "no such pill"
          const g = this.newPill("still", null)
          g.shown = true
          g.target = { ...src.target, x: src.target.x + +rest[0] }
          g.rect = toRect(g.target)
          g.lens = { from: 1, to: 1, t0: 0, value: 1 }
          g.tint = src.tint
          g.dim = src.dim
          g.frost = src.frost
          this.pills.push(g)
        }
        break
      }
      case "probe": {
        // probe [ms]: how long the main loop was ever blocked over the next ms (default 2000):
        // tells a stalled AGS from a compositor that sent no frame callbacks
        const until = GLib.get_monotonic_time() + +(rest[0] ?? 2000) * 1000
        let last = GLib.get_monotonic_time()
        const gaps: number[] = []
        GLib.timeout_add(GLib.PRIORITY_HIGH, 2, () => {
          const now = GLib.get_monotonic_time()
          gaps.push((now - last) / 1000)
          last = now
          if (now < until) return GLib.SOURCE_CONTINUE
          this.probeResult = { maxMs: +Math.max(...gaps).toFixed(1), over10: gaps.filter((g) => g > 10).map((g) => +g.toFixed(1)) }
          return GLib.SOURCE_REMOVE
        })
        return "probing"
      }
      case "stats": {
        // when each animation frame actually reached the screen (wp_presentation), µs → ms
        const clock = a.get_frame_clock()
        if (clock) this.resolveShown(clock)
        const shown = this.shown.map((x) => x.t).filter((t) => t > 0)
        const pres = shown.slice(1).map((t, i) => Math.round((t - shown[i]) / 100) / 10)
        const f = this.frames
        const mean = f.length ? f.reduce((x, y) => x + y, 0) / f.length : 0
        return JSON.stringify({
          renders: a.renderCount,
          gpu: this.gpu.length ? { meanUs: Math.round(this.gpu.reduce((x, y) => x + y, 0) / this.gpu.length), maxUs: Math.max(...this.gpu) } : null,
          highlights: this.highlights.map((h) => ({ key: h.key, rect: rectOfEdges(h.edges), alpha: +h.alpha.toFixed(3), lens: +h.lens.value.toFixed(3), energy: +h.energy.value.toFixed(3), ink: h.ink })),
          snaps: this.snaps,
          causes: this.causes,
          probe: this.probeResult,
          cost: Object.fromEntries(Object.entries(this.cost).map(([k, c]) => [k, { n: c.n, meanMs: +(c.ms / c.n).toFixed(2), maxMs: +c.max.toFixed(2) }])),
          backdrop: a.hasBackdrop,
          ticking: this.tick !== 0,
          scale: a.surfaceScale,
          preset: this.preset,
          overrides: this.overrides,
          pills: this.pills.map((p) => ({ name: p.name, rect: rectOf(p), tint: +p.tint.toFixed(3), dim: +p.dim.toFixed(3), frost: +p.frost.toFixed(2), ink: p.worn ?? p.ink, own: p.ink, lens: p.lens.value })),
          fused: Object.fromEntries(this.fused),
          presented: { intervals: pres, frames: pres.length, meanMs: pres.length ? +(pres.reduce((x, y) => x + y, 0) / pres.length).toFixed(2) : 0, late: pres.filter((x) => x > 20).length },
          lastAnimation: { intervals: f.map((x) => Math.round(x * 10) / 10), frames: f.length, meanMs: +mean.toFixed(2), maxMs: +Math.max(0, ...f).toFixed(2), fps: mean ? +(1000 / mean).toFixed(1) : 0 },
        })
      }
      default:
        return "glass: identity | reset | preset <name> | param <name> <v> | variant regular|clear | hide | show | content on|off | reload | press [pill] | split [pill] | stats"
    }
    this.applyParams()
    this.measureAll()
    this.push()
    return "ok"
  }
}

export const glasses: BarGlass[] = []
