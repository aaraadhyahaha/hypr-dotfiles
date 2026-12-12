import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createRoot } from "ags"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalHyprland from "gi://AstalHyprland"
import Gtk4LayerShell from "gi://Gtk4LayerShell"
import { config } from "./store.ts"
import { items } from "./service.ts"
import { envelope, fitIconSize, layout, LABEL_SPACE, metricsFor, snap, thickness, toRect } from "./layoutModel.ts"
import type { Slot } from "./layoutModel.ts"
import type { DockConfig } from "./configModel.ts"
import type { DockFrame, DrawIcon } from "./frame.ts"
import type { Item, Position, Rect } from "./types.ts"
import { DockStrip, PROBES } from "./DockStrip.ts"
import { iconFor, iconTexture, onTexture, themed, useRenderer, watchTheme } from "./textures.ts"

// The dock's layer window on the primary monitor. T04: static, always visible, no input.
// Until the controller exists (T05) this file also turns items into a frame.

const SIDE_LABEL = 220

type Live = { win: Gtk.Window; strip: DockStrip; origin: () => { x: number; y: number }; frame: () => DockFrame | null }
let live: Live | null = null

/** what `ags request dock state` reports: the frame in screen (global) logical px */
export function dockSnapshot() {
  if (!live) return null
  const f = live.frame()
  const o = live.origin()
  const move = (r: Rect): Rect => ({ x: r.x + o.x, y: r.y + o.y, w: r.w, h: r.h })
  return { visible: live.win.get_mapped(), icons: (f?.icons ?? []).map((i) => ({ key: i.key, rect: move(i.rect), scale: i.scale, badge: i.badge })), separators: (f?.separators ?? []).map(move) }
}

function iconOf(item: Item) {
  if (item.kind === "app") return iconFor(item.app)
  if (item.kind === "minimized") return iconFor({ desktopId: null, key: item.win.appKey })
  if (item.kind === "stack") return themed("folder-download")
  if (item.kind === "trash") return themed(item.full ? "user-trash-full" : "user-trash")
  return null
}

function createDock(c: DockConfig, monitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT, BOTTOM } = Astal.WindowAnchor
  const position: Position = c.position
  const solid = c.mode === "always"
  const hypr = AstalHyprland.get_default()

  const probes = new Map<(typeof PROBES)[number], Gtk.Widget>()
  const probeBox = new Gtk.Box()
  probeBox.add_css_class("dock-probes")
  probeBox.set_can_target(false)
  probeBox.set_focusable(false)
  for (const k of PROBES) {
    const l = new Gtk.Label({ label: "" })
    l.add_css_class(`dock-c-${k}`)
    l.set_can_target(false)
    probes.set(k, l)
    probeBox.append(l)
  }
  const strip = new DockStrip(probes)

  const mag = c.magnify ? c.magnification : 1
  const across = envelope(c.iconSize, mag) + (position === "bottom" ? 0 : SIDE_LABEL - LABEL_SPACE)
  if (position === "bottom") strip.set_size_request(-1, across)
  else strip.set_size_request(across, -1)

  let frame: DockFrame | null = null
  let win!: Gtk.Window
  const surfaceScale = () => win?.get_native()?.get_surface()?.get_scale() ?? monitor.get_scale()

  const build = () => {
    const W = strip.get_width()
    const H = strip.get_height()
    if (!W || !H) return
    const cfg = config.get()
    const list = items.get()
    const scale = surfaceScale()
    const length = position === "bottom" ? W : H
    const slots: Slot[] = list.map((i) => ({ key: i.key, sep: i.kind === "separator" }))
    const size = fitIconSize(slots, cfg.iconSize, length, mag)
    const l = layout(slots, size, length)
    const m = metricsFor(size)
    const th = thickness(size)
    const workspace = hypr.focusedWorkspace?.id ?? -1

    const start = snap(l.start, scale)
    const body = toRect(position, W, H, start, m.edge, snap(l.end, scale) - start, th)
    const icons: DrawIcon[] = []
    const separators: Rect[] = []
    l.items.forEach((p, n) => {
      const item = list[n]
      const main = snap(p.start, scale)
      if (p.sep) {
        const line = snap(p.start + p.size / 2 - 0.5, scale)
        separators.push(toRect(position, W, H, line, m.edge + th * 0.2, 1, th * 0.6))
        return
      }
      const icon = iconOf(item)
      if (!icon) return
      const wins = item.kind === "app" ? item.app.windows : []
      icons.push({
        key: item.key,
        rect: toRect(position, W, H, main, m.edge + m.pad, size, size),
        rest: iconTexture(icon, Math.round(size * scale)),
        hi: mag > 1 ? iconTexture(icon, Math.round(size * mag * scale)) : null,
        scale: 1,
        opacity: 1,
        dots: {
          n: cfg.indicators ? Math.min(wins.length, 3) : 0,
          here: wins.some((w) => w.workspaceId === workspace),
          urgent: wins.some((w) => w.urgent),
        },
        badge: null,
        progress: null,
      })
    })
    frame = { position, body, radius: m.radius, pad: m.pad, icons, separators, label: null }
    strip.setFrame(frame)
  }

  let queued = 0
  const queue = () => {
    if (queued) return
    queued = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
      queued = 0
      build()
      return GLib.SOURCE_REMOVE
    })
  }
  strip.onResize = queue

  const origin = () => {
    const g = monitor.get_geometry()
    return {
      x: g.x + (position === "right" ? g.width - strip.get_width() : 0),
      y: g.y + (position === "bottom" ? g.height - strip.get_height() : 0),
    }
  }

  return createRoot((dispose) => {
    const anchor = (position === "bottom" ? BOTTOM : position === "left" ? LEFT : RIGHT) | (position === "bottom" ? LEFT | RIGHT : TOP | BOTTOM)
    const w = (
      <window
        $={(obj) => {
          const self = obj as Gtk.Window
          win = self
          useRenderer(strip)
          watchTheme()
          if (solid) Gtk4LayerShell.set_exclusive_zone(self, metricsFor(c.iconSize).edge + thickness(c.iconSize))
          self.connect("realize", () => {
            self.get_native()?.get_surface()?.connect("notify::scale", queue)
            queue()
          })
        }}
        name="dock"
        namespace={`dock-${position}${solid ? "-solid" : ""}`}
        class="Dock"
        gdkmonitor={monitor}
        layer={Astal.Layer.TOP}
        anchor={anchor}
        exclusivity={Astal.Exclusivity.NORMAL}
        keymode={Astal.Keymode.NONE}
        application={app}
        // last: the surface maps with every layer-shell property already set
        visible
      >
        <overlay>
          {strip}
          <box $type="overlay" halign={Gtk.Align.START} valign={Gtk.Align.START}>
            {probeBox}
          </box>
        </overlay>
      </window>
    ) as Gtk.Window

    const unsub = [items.subscribe(queue), config.subscribe(queue), onTexture(queue)]
    const ws = hypr.connect("notify::focused-workspace", queue)
    live = { win: w, strip, origin, frame: () => frame }
    return () => {
      unsub.forEach((u) => u())
      hypr.disconnect(ws)
      if (queued) GLib.source_remove(queued)
      if (live?.win === w) live = null
      dispose()
      w.destroy()
    }
  })
}

// One window per (enabled, position, always-or-not): the namespace can't change on a live window.
export default function Dock() {
  let key = ""
  let teardown: (() => void) | null = null
  const sync = () => {
    const c = config.get()
    const next = c.enabled ? `${c.position}|${c.mode === "always"}` : ""
    if (next === key) return
    key = next
    teardown?.()
    teardown = null
    const monitor = app.get_monitors()[0] as Gdk.Monitor | undefined
    if (next && monitor) teardown = createDock(c, monitor)
  }
  config.subscribe(sync)
  sync()
}
