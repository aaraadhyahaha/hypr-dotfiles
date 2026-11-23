import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import { Gdk, Gtk } from "ags/gtk4"
import { EASE, MOTION } from "../../common/motion"
import { GLASS, PRESETS, SPLITS_FROM, type PresetName } from "./config"
import { watchBackdrop } from "./backdrop"
import { atRest, busyFrost, lightGlass, luminance, sameRect, stepSpring, type Rect, type Spring } from "./glassModel"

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
  set_frost(i: number, frost: number): void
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
  // frame stats for the last animation (glass stats)
  frames: number[] = []
  snaps = 0 // content-driven resizes (one render each), for glass stats
  causes: Record<string, number> = {} // what started animations, for glass stats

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
      area.get_frame_clock()?.connect_after("layout", () => this.layout())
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
        this.measure(p)
        if (resting) this.push()
        else moved = true
      }
    }
    if (moved) this.animate("layout")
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
    this.tick = a.add_tick_callback((_w, clock) => {
      const now = clock.get_frame_time() / 1000
      const dt = this.lastFrame ? now - this.lastFrame : 1000 / 60
      if (this.lastFrame) this.frames.push(dt)
      this.lastFrame = now
      const busy = this.step(now, dt)
      this.push()
      if (!busy) {
        this.tick = 0
        return GLib.SOURCE_REMOVE
      }
      return GLib.SOURCE_CONTINUE
    })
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
      a.set_frost(i, p.frost)
      a.set_glow(i, p.at ? Math.max(0, p.press.x) : 0, p.at?.x ?? 0, p.at?.y ?? 0)
    })
    a.set_shape_count(live.length)
  }

  // ---- debug requests: `ags request glass <cmd>` ----

  request(args: string[]): string {
    const a = this.area
    if (!a) return "glass unavailable (regular material)"
    const [cmd, ...rest] = args
    switch (cmd) {
      case "identity":
        // no optics at all: a capture must equal the bare wallpaper
        this.overrides = { thickness: 0, specular: 0, shadow: 0, "edge-shade": 0, chroma: 0, squish: 0, frost: 0, glow: 0, tint: 0 }
        break
      case "reset":
        this.overrides = {}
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
      case "stats": {
        const f = this.frames
        const mean = f.length ? f.reduce((x, y) => x + y, 0) / f.length : 0
        return JSON.stringify({
          renders: a.renderCount,
          snaps: this.snaps,
          causes: this.causes,
          backdrop: a.hasBackdrop,
          ticking: this.tick !== 0,
          scale: a.surfaceScale,
          preset: this.preset,
          overrides: this.overrides,
          pills: this.pills.map((p) => ({ name: p.name, rect: rectOf(p), tint: +p.tint.toFixed(3), dim: +p.dim.toFixed(3), frost: +p.frost.toFixed(2), ink: p.ink, lens: p.lens.value })),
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
