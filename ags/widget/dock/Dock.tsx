import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createRoot } from "ags"
import Gtk4LayerShell from "gi://Gtk4LayerShell"
import { config } from "./store.ts"
import { items } from "./service.ts"
import { envelope, LABEL_SPACE, metricsFor, thickness } from "./layoutModel.ts"
import type { DockConfig } from "./configModel.ts"
import type { Position, Rect } from "./types.ts"
import { DockStrip, PROBES } from "./DockStrip.ts"
import { DockController } from "./controller.ts"
import { onTexture, useRenderer, watchTheme } from "./textures.ts"
import { Visibility, holdDock, setCurrent } from "./visibility.ts"
import { DockMenu } from "./Menu.tsx"

// The dock's layer window on the primary monitor. Input and frames live in controller.ts.

const SIDE_LABEL = 220

type Live = { win: Gtk.Window; controller: DockController; menu: () => DockMenu | null; origin: () => { x: number; y: number } }
let live: Live | null = null

/** what `ags request dock state` reports: the frame in screen (global) logical px */
export function dockSnapshot() {
  if (!live) return null
  const f = live.controller.frame()
  const o = live.origin()
  const move = (r: Rect): Rect => ({ x: r.x + o.x, y: r.y + o.y, w: r.w, h: r.h })
  return { visible: live.win.get_mapped(), icons: (f?.icons ?? []).map((i) => ({ key: i.key, rect: move(i.rect), scale: i.scale, presence: i.presence, badge: i.badge })), separators: (f?.separators ?? []).map(move) }
}

/** screen (global) logical px -> surface coords, same path as real motion */
export function dockPointer(at: { x: number; y: number } | null): boolean {
  if (!live) return false
  const o = live.origin()
  live.controller.setPointer(at && { x: at.x - o.x, y: at.y - o.y })
  return true
}

/** `ags request dock debug menu <key>` */
export function dockMenu(key: string): boolean {
  return !!live && live.controller.openMenu(key)
}

export const dockStats = () => live?.controller.stats() ?? null

function createDock(c: DockConfig, monitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT, BOTTOM } = Astal.WindowAnchor
  const position: Position = c.position
  const solid = c.mode === "always"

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

  const controller = new DockController(strip, monitor)
  let menu: DockMenu | null = null
  controller.setItems(items.get())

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
          useRenderer(strip)
          watchTheme()
          if (solid) Gtk4LayerShell.set_exclusive_zone(self, metricsFor(c.iconSize).edge + thickness(c.iconSize))
          self.connect("realize", () => {
            self.get_native()?.get_surface()?.connect("notify::scale", () => controller.schedule())
            controller.schedule()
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
        // Visibility maps it, after every layer-shell property is set
        visible={false}
      >
        <overlay
          $={(o) => {
            const overlay = o as Gtk.Overlay
            menu = new DockMenu({
              overlay,
              position,
              onOpen: () => {
                holdDock("menu", true)
                controller.freeze(true)
                ;(overlay.get_root() as Astal.Window).keymode = Astal.Keymode.ON_DEMAND
              },
              onClose: () => {
                ;(overlay.get_root() as Astal.Window).keymode = Astal.Keymode.NONE
                controller.freeze(false)
                holdDock("menu", false)
              },
            })
            controller.onMenu = (key, rect, alt) => menu?.open(key, rect, alt)
          }}
        >
          {strip}
          <box $type="overlay" halign={Gtk.Align.START} valign={Gtk.Align.START}>
            {probeBox}
          </box>
        </overlay>
      </window>
    ) as Gtk.Window

    // the 2px trigger on the screen edge: dodge and autohide reveal the dock from it
    const edge = solid ? null : (
      <window
        name="dock-edge"
        namespace="dock-edge"
        class="Dock"
        gdkmonitor={monitor}
        layer={Astal.Layer.TOP}
        anchor={anchor}
        exclusivity={Astal.Exclusivity.IGNORE}
        keymode={Astal.Keymode.NONE}
        application={app}
        visible={false}
      >
        <box class="dock-edge" widthRequest={position === "bottom" ? -1 : 2} heightRequest={position === "bottom" ? 2 : -1} />
      </window>
    ) as Gtk.Window | null

    const vis = new Visibility({ win: w, edge, monitorName: monitor.get_connector() ?? "", controller, position })
    edge && (edge.visible = true)
    setCurrent(vis)

    const unsub = [items.subscribe(() => (controller.setItems(items.get()), vis.refresh())), config.subscribe(() => controller.schedule()), onTexture(() => controller.invalidate())]
    live = { win: w, controller, menu: () => menu, origin }
    return () => {
      unsub.forEach((u) => u())
      menu?.dispose()
      vis.dispose()
      setCurrent(null)
      edge?.destroy()
      controller.dispose()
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
