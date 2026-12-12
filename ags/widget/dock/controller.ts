import GLib from "gi://GLib"
import cairo from "cairo"
import { Gdk, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import AstalHyprland from "gi://AstalHyprland"
import { config } from "./store.ts"
import { activeAddress, run } from "./service.ts"
import { decide } from "./clickModel.ts"
import type { Click } from "./clickModel.ts"
import { TIMING } from "./configModel.ts"
import { fitIconSize, hitTest, layout, LABEL_SPACE, metricsFor, snap, thickness, toAxes, toRect } from "./layoutModel.ts"
import type { Layout, Slot } from "./layoutModel.ts"
import type { DockFrame, DrawIcon } from "./frame.ts"
import type { Item, Position, Rect } from "./types.ts"
import type { DockStrip } from "./DockStrip.ts"
import { iconFor, iconTexture, themed } from "./textures.ts"
import { openPath } from "../files/Files.tsx"

// Input, state and frame building for one dock surface. T05: builds on demand; T06 makes it a frame loop.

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

export class DockController {
  private strip: DockStrip
  private monitor: Gdk.Monitor
  private position: Position
  private list: Item[] = []
  private pointer: { x: number; y: number } | null = null
  private pressed: { key: string; x: number; y: number } | null = null
  private held = false
  private holdTimer = 0
  private entries: Entry[] = []
  private lay: Layout | null = null
  private current: DockFrame | null = null
  private region = ""
  private raf = 0
  private hypr = AstalHyprland.get_default()
  private ws = 0
  private cleanup: (() => void)[] = []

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
    motion.connect("leave", () => {
      this.stopHold()
      this.setPointer(null)
    })
    strip.add_controller(motion)

    const click = new Gtk.GestureClick({ button: 0 })
    click.connect("pressed", (g: Gtk.GestureClick, _n: number, x: number, y: number) => {
      const hit = this.hitAt(x, y)
      this.held = false
      this.stopHold()
      if (!hit) {
        this.pressed = null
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
      })
    })
    strip.add_controller(click)

    strip.onResize = () => this.schedule()
    const map = strip.connect("map", () => {
      this.region = ""
      this.schedule()
    })
    this.cleanup.push(() => strip.disconnect(map))
    this.ws = this.hypr.connect("notify::focused-workspace", () => this.schedule())
  }

  setItems(items: Item[]) {
    this.list = items
    this.region = ""
    this.schedule()
  }

  setPointer(at: { x: number; y: number } | null) {
    const same = at && this.pointer && at.x === this.pointer.x && at.y === this.pointer.y
    this.pointer = at
    if (!same) this.schedule()
  }

  frame() {
    return this.current
  }

  hitAt(x: number, y: number): { item: Item; rect: Rect } | null {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!this.lay || !W || !H) return null
    const { main, cross } = toAxes(this.position, W, H, x, y)
    const size = this.lay.items.find((i) => !i.sep)?.size ?? 0
    const m = metricsFor(size)
    if (cross < 0 || cross > m.edge + thickness(size)) return null
    const n = hitTest(this.lay, main)
    if (n < 0) return null
    return this.entries.find((e) => e.item === this.list[n]) ?? null
  }

  rects() {
    return this.entries.map((e) => ({ key: e.item.key, kind: e.item.kind, rect: e.rect }))
  }

  schedule() {
    if (this.raf) return
    this.raf = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
      this.raf = 0
      this.build()
      return GLib.SOURCE_REMOVE
    })
  }

  dispose() {
    this.stopHold()
    if (this.raf) GLib.source_remove(this.raf)
    this.raf = 0
    this.hypr.disconnect(this.ws)
    this.cleanup.forEach((f) => f())
    this.strip.onResize = null
  }

  private stopHold() {
    if (this.holdTimer) GLib.source_remove(this.holdTimer)
    this.holdTimer = 0
  }

  private activate(key: string, click: Click) {
    const item = this.list.find((i) => i.key === key)
    if (!item) return
    if (item.kind === "app") {
      const a = decide(item.app, click, activeAddress.get(), config.get().clickFocused)
      if (a.type === "menu") console.log("dock: menu", key)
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

  private build() {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!W || !H) return
    const position = this.position
    const cfg = config.get()
    const list = this.list
    const mag = cfg.magnify ? cfg.magnification : 1
    const scale = this.surfaceScale()
    const length = position === "bottom" ? W : H
    const slots: Slot[] = list.map((i) => ({ key: i.key, sep: i.kind === "separator" }))
    const size = fitIconSize(slots, cfg.iconSize, length, mag)
    const l = layout(slots, size, length)
    const m = metricsFor(size)
    const th = thickness(size)
    const workspace = this.hypr.focusedWorkspace?.id ?? -1

    const start = snap(l.start, scale)
    const body = toRect(position, W, H, start, m.edge, snap(l.end, scale) - start, th)
    const icons: DrawIcon[] = []
    const separators: Rect[] = []
    const entries: Entry[] = []
    l.items.forEach((p, n) => {
      const item = list[n]
      const main = snap(p.start, scale)
      if (p.sep) {
        const line = snap(p.start + p.size / 2 - 0.5, scale)
        const r = toRect(position, W, H, line, m.edge + th * 0.2, 1, th * 0.6)
        separators.push(r)
        entries.push({ item, rect: r })
        return
      }
      const icon = iconOf(item)
      if (!icon) return
      const wins = item.kind === "app" ? item.app.windows : []
      const rect = toRect(position, W, H, main, m.edge + m.pad, size, size)
      entries.push({ item, rect })
      icons.push({
        key: item.key,
        rect,
        rest: iconTexture(icon, Math.round(size * scale)),
        hi: mag > 1 ? iconTexture(icon, Math.round(size * mag * scale)) : null,
        scale: 1,
        opacity: this.pressed?.key === item.key ? PRESSED_OPACITY : 1,
        dots: {
          n: cfg.indicators ? Math.min(wins.length, 3) : 0,
          here: wins.some((w) => w.workspaceId === workspace),
          urgent: wins.some((w) => w.urgent),
        },
        badge: null,
        progress: null,
      })
    })
    this.lay = l
    this.entries = entries

    const over = this.pointer ? this.hitAt(this.pointer.x, this.pointer.y) : null
    const text = over ? nameOf(over.item) : null
    const label = over && text ? { text, anchor: over.rect } : null

    this.current = { position, body, radius: m.radius, pad: m.pad, icons, separators, label }
    this.strip.setFrame(this.current)
    this.applyRegion(body, W, H)
  }

  // the body stretched to the screen edge: the gap below it stays clickable, the rest passes through
  private applyRegion(body: Rect, W: number, H: number) {
    const surface = this.strip.get_native()?.get_surface()
    if (!surface) return
    const r: Rect =
      this.position === "bottom"
        ? { x: body.x, y: body.y, w: body.w, h: H - body.y }
        : this.position === "left"
          ? { x: 0, y: body.y, w: body.x + body.w, h: body.h }
          : { x: body.x, y: body.y, w: W - body.x, h: body.h }
    const sig = `${W}x${H}:${r.x},${r.y},${r.w},${r.h}`
    if (sig === this.region) return
    this.region = sig
    const region = new cairo.Region()
    region.unionRectangle({ x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.w), height: Math.ceil(r.h) })
    surface.set_input_region(region)
    this.strip.queue_draw()
  }
}

