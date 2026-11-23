import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import { Gdk, Gtk } from "ags/gtk4"
import { EASE, MOTION } from "../../common/motion"
import { GLASS, PRESETS, SPLITS_FROM, type PresetName } from "./config"
import { watchBackdrop } from "./backdrop"
import {
  atRest, busyFrost, dropletShape, edgesOf, highlightInk, highlightRect, lightGlass, luminance, rectOfEdges, sameRect,
  stepDroplet, stepSpring, type Edges, type Rect, type Spring,
} from "./glassModel"

// Liquid Glass for the bar (bar.glass). One Glass.Area spans the whole bar and draws every
// pill as a smooth union of rounded-rect SDFs; the bar's content sits on top in an overlay
// and is never refracted.
//
// Power: nothing here polls. The pills' rects are read on the frame clock's layout phase
// (which only runs when GTK relayouts for its own reasons), and a tick callback exists only
// while a spring or lens ramp is moving. Glass.Area renders only when a uniform changed.

// ---- the native helper, imported guarded: without it the bar uses the regular material ----

type GlassArea = Gtk.Widget & {
  renderCount: number
  hasBackdrop: boolean
  surfaceScale: number
  get_error(): GLib.Error | null
  load_backdrop(path: string): boolean
  clear_backdrop(): void
  measure_luminance(x: number, y: number, w: number, h: number): number
  measure_quantile(x: number, y: number, w: number, h: number, q: number): number
  measure_detail(x: number, y: number, w: number, h: number): number
  set_shape_extra(i: number, frost: number, energy: number): void
  set_highlight_count(n: number): void
  set_highlight(i: number, x: number, y: number, w: number, h: number, radius: number, alpha: number, lens: number, energy: number, r: number, g: number, b: number): void
  set_accent_color(r: number, g: number, b: number): void
  gpuUs: number
  set_origin(x: number, y: number): void
  set_shape_count(n: number): void
  set_shape(i: number, x: number, y: number, w: number, h: number, radius: number, press: number, lens: number, tint: number, dim: number): void
  set_param(name: string, value: number): boolean
  set_glow(i: number, glow: number, x: number, y: number): void
  set_tint_color(r: number, g: number, b: number): void
}
type GlassLib = { Area: new (props: Partial<Gtk.Widget.ConstructorProps> & { debug?: boolean }) => GlassArea }

// GLASS.enabled off: gi://Glass is never loaded, so no Glass.Area, GL context or wallprep
let lib: GlassLib | null = null
if (GLASS.enabled) {
  try {
    lib = (await import("gi://Glass")).default as unknown as GlassLib
  } catch (e) {
    console.warn(`glass: gi://Glass unavailable, bar uses the regular material (${e})`)
  }
}
export const glassAvailable = () => lib !== null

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
  pill: Pill
  accent: boolean // accent tint (active, on) or the pill's ink (hover, open, anchor)
  alpha: number
  target: Rect
  edges: Edges
  moving: boolean
  lens: Ramp
  energy: Ramp // open state
  ink: "light" | "dark" | null // content colour on an accent highlight
}
type Item = { button: Gtk.Button; menu: Gtk.MenuButton | null }

type Pill = {
  name: string
  widget: Gtk.Widget | null // null: a demo ghost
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

type Overrides = Partial<Record<keyof typeof GLASS.shader, number>> & { tint?: number }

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

  constructor(private connector: string) {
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
      this.readColors()
      area.get_frame_clock()?.connect_after("layout", () => this.timed("layout", () => this.layout()))
      GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => (this.layout(), GLib.SOURCE_REMOVE))
      const w = watchBackdrop(this.connector, (p) => this.loadBackdrop(p?.path ?? null))
      this.monitor = w.monitor // keep the file monitor alive
      this.reload = w.reload
      this.watchPress()
    })
  }

  // ---- inputs ----

  attach(win: Gtk.Window) {
    this.win = win
  }

  track(name: string, widget: Gtk.Widget) {
    this.pills.push(this.newPill(name, widget))
  }

  private newPill(name: string, widget: Gtk.Widget | null): Pill {
    return {
      name, widget, shown: false, target: null, rect: null,
      lens: { from: 0, to: 0, t0: 0, value: 0 }, press: spring(0), pressed: 0, tint: 0, dim: 0, frost: 0, ink: "light", at: null,
      energy: ramp(0), items: [],
    }
  }

  private applyParams() {
    const a = this.area
    if (!a) return
    for (const [k, v] of Object.entries({ ...GLASS.shader, ...PRESETS[this.preset].shader, ...this.overrides }))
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
    for (const p of this.pills) this.measure(p)
    this.push()
  }

  // adaptive tint for a pill's resting rect: measured once per wallpaper/layout, not per frame
  private measure(p: Pill) {
    this.timed("measure", () => this.measureNow(p))
  }
  private toMeasure = new Set<Pill>()
  private measureLater(p: Pill) {
    if (this.toMeasure.size === 0)
      GLib.idle_add(GLib.PRIORITY_LOW, () => {
        const ps = [...this.toMeasure]
        this.toMeasure.clear()
        for (const q of ps) this.measure(q)
        this.push()
        return GLib.SOURCE_REMOVE
      })
    this.toMeasure.add(p)
  }
  private measureNow(p: Pill) {
    const a = this.area
    if (!a || !p.target) return
    const tint = this.variant === "clear" ? GLASS.tint.clear : (PRESETS[this.preset].tint ?? GLASS.tint.regular)
    const spec = { contrast: GLASS.tint.contrast, worst: GLASS.tint.worst, ...tint, inkLight: GLASS.ink.light, inkDark: GLASS.ink.dark, tint: this.tintY }
    const r = p.target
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
    p.frost = this.overrides.frost !== undefined ? 0 : busy.frost
    p.tint = this.overrides.tint ?? t.tint
    p.dim = this.overrides.tint !== undefined ? 0 : t.dim
    p.ink = t.ink
    p.widget?.remove_css_class(t.ink === "dark" ? "ink-light" : "ink-dark")
    p.widget?.add_css_class(`ink-${t.ink}`)
  }

  // ---- layout: runs after GTK allocated, only on frames where GTK relayouts anyway ----

  private layout() {
    const a = this.area
    if (!a) return
    const [, o] = a.compute_point(this.win, new Graphene.Point({ x: 0, y: 0 }))
    const win = this.win as Gtk.Window & { marginLeft?: number; marginTop?: number }
    a.set_origin((win.marginLeft ?? 0) + o.x, (win.marginTop ?? 0) + o.y)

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
    if (moved) this.animate("layout")
    this.scanLater()
    this.queueHighlights()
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
      this.queueHighlights()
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
        if (w instanceof Gtk.Button) {
          items.push({ button: w, menu })
          if (!this.wired.has(w)) w.connect("notify::css-classes", () => this.queueHighlights())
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

  private refreshHighlights() {
    const a = this.area
    if (!a) return
    const want = this.wanted()
    let moved = false
    for (const [key, w] of want) {
      let h = this.highlights.find((x) => x.key === key)
      if (!h) {
        // appears: grows out of its own centre as the lens ramps in
        const c = w.rect
        const seed = { x: c.x + c.w * 0.25, y: c.y + c.h * 0.25, w: c.w * 0.5, h: c.h * 0.5 }
        h = { key, item: w.item, pill: w.pill, accent: w.accent, alpha: w.alpha, target: w.rect, edges: edgesOf(seed), moving: true, lens: ramp(0), energy: ramp(0), ink: null }
        this.highlights.push(h)
        moved = true
      } else if (!sameRect(h.target, w.rect)) {
        // a new item: the droplet travels there. The same item moved (layout): snap, unless
        // it's already on its way (the workspace pip still growing into place)
        if (h.item !== w.item || h.moving || h.lens.to === 0) moved = true
        else h.edges = edgesOf(w.rect)
        h.target = w.rect
      }
      if (h.lens.to !== 1 || h.energy.to !== w.energy || h.alpha !== w.alpha) moved = true
      h.item = w.item
      h.pill = w.pill
      h.accent = w.accent
      h.alpha = w.alpha
      rampTo(h.lens, 1)
      rampTo(h.energy, w.energy)
      this.inkFor(h)
    }
    for (const h of this.highlights)
      if (!want.has(h.key) && h.lens.to !== 0) {
        rampTo(h.lens, 0)
        rampTo(h.energy, 0)
        this.setInk(h.item, null)
        // gathers back into its centre as it goes
        const t = h.target
        h.target = { x: t.x + t.w * 0.25, y: t.y + t.h * 0.25, w: t.w * 0.5, h: t.h * 0.5 }
        moved = true
      }
    if (moved || this.pills.some((p) => p.energy.value !== p.energy.to)) this.animate("highlight")
    else this.push()
  }

  // content on an accent highlight reads against the highlight, not the pill
  private inkFor(h: Highlight) {
    const a = this.area!
    if (!h.accent) return this.setInk(h.item, null)
    const r = h.target
    const back = a.measure_luminance(r.x, r.y, r.w, r.h)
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
    this.ramp(p, 1)
    this.measure(p)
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

  private watchPress() {
    const legacy = new Gtk.EventControllerLegacy({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
    legacy.connect("event", (_c, ev: Gdk.Event) => {
      const t = ev.get_event_type()
      if (t === Gdk.EventType.BUTTON_PRESS || t === Gdk.EventType.TOUCH_BEGIN) {
        const [, x, y] = ev.get_position()
        const hit = this.pills.find((p) => {
          if (!p.widget || !p.shown) return false
          const [ok, b] = p.widget.compute_bounds(this.win)
          return ok && x >= b.get_x() && x < b.get_x() + b.get_width() && y >= b.get_y() && y < b.get_y() + b.get_height()
        })
        if (hit) {
          const [, q] = this.win.compute_point(this.area!, new Graphene.Point({ x, y }))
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
    this.win.add_controller(legacy)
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
    let busy = false
    for (const p of this.pills) {
      if (p.rect && p.target) {
        for (const k of ["x", "y", "w", "h"] as const) {
          const s = p.rect[k]
          if (atRest(s, p.target[k])) {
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
      if (atRest(p.press, want, 1e-3)) p.press = spring(want)
      else {
        p.press = stepSpring(p.press, want, dt, pressResponse, damping)
        busy = true
      }
      if (p.pressed < 0) busy = true // a tap waiting out its minimum squish

      const l = p.lens
      if (l.value !== l.to) {
        if (l.t0 < 0) l.t0 = now
        const k = Math.min(1, (now - l.t0) / lensIn)
        l.value = l.from + (l.to - l.from) * EASE.out(k)
        if (k >= 1) l.value = l.to
        busy = true
      }
    }
    const stepRamp = (r: Ramp) => {
      if (r.value === r.to) return false
      if (r.t0 < 0) r.t0 = now
      const k = Math.min(1, (now - r.t0) / lensIn)
      r.value = k >= 1 ? r.to : r.from + (r.to - r.from) * EASE.out(k)
      return true
    }
    for (const p of this.pills) busy = stepRamp(p.energy) || busy
    const { dropLead, dropTrail } = GLASS.motion
    for (const h of this.highlights) {
      const d = stepDroplet(h.edges, h.target, dt, dropLead, dropTrail)
      h.edges = d.edges
      h.moving = d.moving
      const l = stepRamp(h.lens)
      const e = stepRamp(h.energy)
      busy = l || e || d.moving || busy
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
    const live = this.hidden ? [] : this.pills.filter((p) => p.rect && (p.shown || p.merging || p.lens.value > 0))
    live.forEach((p, i) => {
      const r = rectOf(p)!
      a.set_shape(i, r.x, r.y, r.w, r.h, GLASS.radius, p.press.x, p.lens.value, p.tint, p.dim)
      a.set_shape_extra(i, p.frost, this.plain ? 0 : p.energy.value)
      a.set_glow(i, p.at ? Math.max(0, p.press.x) : 0, p.at?.x ?? 0, p.at?.y ?? 0)
    })
    a.set_shape_count(live.length)
    const hls = this.hidden || this.plain ? [] : this.highlights.filter((h) => h.pill.shown && h.lens.value > 0).slice(0, 8)
    hls.forEach((h, i) => {
      // stretched on its way, the droplet thins a little
      const r = dropletShape(rectOfEdges(h.edges), h.target.w)
      const ink = h.pill.ink === "light" ? 1 : 0
      const c = h.accent ? this.accent : { r: ink, g: ink, b: ink }
      a.set_highlight(i, r.x, r.y, r.w, r.h, GLASS.radius, h.alpha, h.lens.value, h.energy.value, c.r, c.g, c.b)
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
          pills: this.pills.map((p) => ({ name: p.name, rect: rectOf(p), tint: +p.tint.toFixed(3), dim: +p.dim.toFixed(3), frost: +p.frost.toFixed(2), ink: p.ink, lens: p.lens.value })),
          presented: { intervals: pres, frames: pres.length, meanMs: pres.length ? +(pres.reduce((x, y) => x + y, 0) / pres.length).toFixed(2) : 0, late: pres.filter((x) => x > 20).length },
          lastAnimation: { intervals: f.map((x) => Math.round(x * 10) / 10), frames: f.length, meanMs: +mean.toFixed(2), maxMs: +Math.max(0, ...f).toFixed(2), fps: mean ? +(1000 / mean).toFixed(1) : 0 },
        })
      }
      default:
        return "glass: identity | reset | preset <name> | param <name> <v> | variant regular|clear | hide | show | content on|off | reload | press [pill] | split [pill] | stats"
    }
    this.applyParams()
    for (const p of this.pills) this.measure(p)
    this.push()
    return "ok"
  }
}

export const glasses: BarGlass[] = []
