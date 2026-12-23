import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createRoot } from "ags"
import GLib from "gi://GLib"
import AstalHyprland from "gi://AstalHyprland"
import Gtk4LayerShell from "gi://Gtk4LayerShell"
import { config } from "./store.ts"
import { items } from "./service.ts"
import { envelope, LABEL_SPACE, metricsFor, thickness } from "./layoutModel.ts"
import { ICON_MAX, type DockConfig } from "./configModel.ts"
import type { Position, Rect } from "./types.ts"
import { DockStrip, PROBES } from "./DockStrip.ts"
import { DockController } from "./controller.ts"
import { onTexture, useRenderer, watchTheme } from "./textures.ts"
import { Visibility, addVisibility } from "./visibility.ts"
import { DockMenu } from "./Menu.tsx"
import { DockPreviews, hasPreviews } from "./Previews.tsx"
import { DockKeyboard } from "./keyboard.ts"
import { nthApp } from "./keyboardModel.ts"
import { addDockSite } from "./Effect.ts"

// The dock's layer window on each monitor it is shown on (the primary one, or all). Input and frames live in controller.ts.

const SIDE_LABEL = 220

type Live = { win: Gtk.Window; controller: DockController; keyboard: () => DockKeyboard | null; monitor: Gdk.Monitor; previews: () => DockPreviews | null; origin: () => { x: number; y: number } }
// every dock window that exists; the first is the primary monitor's, which the debug commands drive
const lives: Live[] = []
const primary = () => lives[0] ?? null

/** what `ags request dock state` reports: the frame in screen (global) logical px */
export function dockSnapshot() {
  const live = primary()
  if (!live) return null
  const f = live.controller.frame()
  const o = live.origin()
  const move = (r: Rect): Rect => ({ x: r.x + o.x, y: r.y + o.y, w: r.w, h: r.h })
  return { visible: live.win.get_mapped(), icons: (f?.icons ?? []).map((i) => ({ key: i.key, rect: move(i.rect), scale: i.scale, presence: i.presence, badge: i.badge, progress: i.progress })), separators: (f?.separators ?? []).map(move), label: f?.label?.text ?? null, lid: f?.icons.find((i) => i.lid)?.lid?.open ?? 0 }
}

/** screen (global) logical px -> surface coords, same path as real motion */
export function dockPointer(at: { x: number; y: number } | null): boolean {
  const live = primary()
  if (!live) return false
  const o = live.origin()
  live.controller.setPointer(at && { x: at.x - o.x, y: at.y - o.y })
  return true
}

/** `ags request dock debug menu <key>` */
export function dockMenu(key: string): boolean {
  return !!primary() && primary()!.controller.openMenu(key)
}

/** `ags request dock debug stack <path>` */
export function dockStack(path: string): boolean {
  return !!primary() && primary()!.controller.openStack(path)
}

/** `ags request dock debug previews <key>` */
export function dockPreviews(key: string): boolean {
  const live = primary()
  const item = items.get().find((i) => i.key === key)
  if (!live || !live.controller.rectOf(key) || !item || !hasPreviews(item)) return false
  live.previews()?.show(key)
  return true
}

/** `ags request dock focus`: into keyboard mode on the focused monitor's dock, or out of it */
export function dockFocus(): string {
  const on = lives.find((l) => l.keyboard()?.active)
  if (on) {
    on.keyboard()!.leave()
    return "ok"
  }
  const name = AstalHyprland.get_default().focusedMonitor?.name
  const live = lives.find((l) => l.monitor.get_connector() === name) ?? primary()
  if (!live) return "error: no dock"
  return live.keyboard()?.enter() ? "ok" : "error: the dock can't be shown here"
}

/** `ags request dock activate <n>`: a click on the n-th app */
export function dockActivate(n: string): boolean {
  const live = primary()
  const key = live && nthApp(items.get(), n)
  if (!key) return false
  live.keyboard()?.leave()
  live.controller.activate(key, { button: "left", shift: false, ctrl: false })
  return true
}

export const dockStats = () => primary()?.controller.stats() ?? null

/** how many dock windows exist (one per monitor in "all") */
export const dockCount = () => lives.length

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
    if (k === "audio-ink") l.add_css_class("icon") // the disc's glyph takes its font from here
    l.set_can_target(false)
    probes.set(k, l)
    probeBox.append(l)
  }
  const strip = new DockStrip(probes)

  // The surface's size across the dock is the envelope of the BIGGEST icons, so the icon size can change
  // (a resize drag, `config set iconSize`) without the surface changing: Hyprland animates a layer's
  // geometry (`layers` in animations.lua), which would drop the dock below the screen edge for 320ms and
  // shift the pointer's coordinates under a drag, and `no_anim` would kill the dodge/autohide slide.
  // The input region keeps the empty part click-through.
  let across = 0
  const acrossFor = () => {
    const c = config.get()
    const mag = c.magnify ? c.magnification : 1
    return envelope(ICON_MAX, mag) + (position === "bottom" ? 0 : SIDE_LABEL - LABEL_SPACE)
  }
  const setAcross = () => {
    const next = acrossFor()
    if (next === across) return false
    const shrinks = next < across
    across = next
    if (position === "bottom") strip.set_size_request(-1, across)
    else strip.set_size_request(across, -1)
    return shrinks
  }
  setAcross()

  const controller = new DockController(strip, monitor)
  let menu: DockMenu | null = null
  let previews: DockPreviews | null = null
  let vis!: Visibility // this dock's own: a menu or drag here holds this dock only
  let keyboard: DockKeyboard | null = null
  controller.setItems(items.get())
  const zone = () => metricsFor(controller.restSize()).edge + thickness(controller.restSize())

  // a side dock is anchored top and bottom: Hyprland sizes it below the bar, so it ends at the monitor's bottom
  const origin = () => {
    const g = monitor.get_geometry()
    return {
      x: g.x + (position === "right" ? g.width - strip.get_width() : 0),
      y: g.y + g.height - strip.get_height(),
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
          if (solid) Gtk4LayerShell.set_exclusive_zone(self, zone())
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
              extent: () => controller.menuExtent(),
              onOpen: () => {
                keyboard?.leave(true)
                vis.hold("menu", true)
                controller.freeze(true)
                ;(overlay.get_root() as Astal.Window).keymode = Astal.Keymode.ON_DEMAND
              },
              onClose: () => {
                ;(overlay.get_root() as Astal.Window).keymode = Astal.Keymode.NONE
                controller.freeze(false)
                vis.hold("menu", false)
              },
              onShowAll: (key) => previews?.show(key),
              height: () => monitor.get_geometry().height,
              scale: () => overlay.get_native()?.get_surface()?.get_scale() ?? monitor.get_scale(),
              onDrag: (on) => vis.hold("stack-drag", on),
            })
            controller.onStack = (path, rect) => (previews?.dismiss(), menu?.openStack(path, rect).catch(console.error))
            controller.onMenu = (key, rect, alt) => (previews?.dismiss(), menu?.open(key, rect, alt))
            const grab = (on: boolean) => {
              if (on) keyboard?.leave()
              controller.freeze(on)
              ;(overlay.get_root() as Astal.Window).keymode = on ? Astal.Keymode.ON_DEMAND : Astal.Keymode.NONE
            }
            let grabbed = false
            previews = new DockPreviews({
              overlay,
              position,
              extent: () => controller.menuExtent(),
              room: () => ({ w: monitor.get_geometry().width, h: monitor.get_geometry().height }),
              scale: () => overlay.get_native()?.get_surface()?.get_scale() ?? monitor.get_scale(),
              rectOf: (key) => controller.rectOf(key),
              onOpen: (key, sticky) => {
                vis.hold("previews", true)
                controller.preview(key)
                if (sticky) grab((grabbed = true))
              },
              onClose: () => {
                controller.preview(null)
                if (grabbed) grab((grabbed = false))
                vis?.hold("previews", false)
              },
            })
            controller.onHover = (item, outward) => previews?.hover(item, outward)
            controller.onFollow = (rect) => previews?.follow(rect)
            controller.onHoverEnd = (key) => previews?.dismiss(key)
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

    // keyboard mode takes no click from the compositor: a click beside the dock lands here and ends it
    const catcher = (
      <window
        name="dock-catch"
        namespace="dock-catch"
        class="Dock"
        gdkmonitor={monitor}
        layer={Astal.Layer.TOP}
        anchor={TOP | BOTTOM | LEFT | RIGHT}
        exclusivity={Astal.Exclusivity.IGNORE}
        keymode={Astal.Keymode.NONE}
        application={app}
        visible={false}
      >
        <box class="dock-edge" />
      </window>
    ) as Gtk.Window

    vis = new Visibility({ win: w, edge, monitorName: monitor.get_connector() ?? "", controller, position })
    const removeVis = addVisibility(vis)
    const removeSite = addDockSite({ monitor, position, controller, strip, vis })
    keyboard = new DockKeyboard({ win: w as Astal.Window, catcher, controller, vis, position })
    edge && (edge.visible = true)

    // the exclusive zone follows the icon size, and only when it is committed (config changes after the
    // pointer is released), never while a resize drag is still going
    let zoneNow = solid ? zone() : 0
    const fit = () => {
      if (setAcross()) {
        // a layer surface keeps its largest size: ask for the natural one again across the dock,
        // and keep the length along it (anchored at both ends, the compositor sizes it)
        w.set_default_size(position === "bottom" ? w.get_width() : -1, position === "bottom" ? -1 : w.get_height())
        w.queue_resize()
      }
      if (solid && zone() !== zoneNow) Gtk4LayerShell.set_exclusive_zone(w, (zoneNow = zone()))
    }
    controller.onDrag = (on) => {
      if (on) keyboard?.leave()
      vis.hold("drag", on)
      ;(w as Astal.Window).keymode = on ? Astal.Keymode.ON_DEMAND : Astal.Keymode.NONE // Escape cancels
    }
    // files, apps and folders dragged in from outside keep the dock up too
    controller.onDrop = (on) => vis.hold("drag", on)
    const keys = new Gtk.EventControllerKey()
    keys.connect("key-pressed", (_c, key: number) => {
      if (key !== Gdk.KEY_Escape || !controller.dragging) return false
      controller.cancelDrag()
      return true
    })
    w.add_controller(keys)

    const unsub = [items.subscribe(() => (controller.setItems(items.get()), vis.refresh())), config.subscribe(() => (fit(), controller.schedule())), onTexture(() => controller.invalidate())]
    const entry: Live = { win: w, controller, keyboard: () => keyboard, monitor, previews: () => previews, origin }
    lives.push(entry)
    return () => {
      unsub.forEach((u) => u())
      keyboard?.dispose()
      menu?.dispose()
      previews?.dispose()
      removeSite()
      vis.dispose()
      removeVis()
      edge?.destroy()
      catcher.destroy()
      controller.dispose()
      lives.splice(lives.indexOf(entry), 1)
      dispose()
      w.destroy()
    }
  })
}

// One window per monitor shown on and (position, always-or-not): the namespace can't change on a live window.
// The set follows config.monitors and the display's monitor list (a monitor plugged or removed rebuilds the docks).
const REBUILD_DELAY = 150 // a burst of monitor changes is one rebuild

export default function Dock() {
  let key = ""
  let shownOn: Gdk.Monitor[] = []
  let teardowns: (() => void)[] = []
  const sync = () => {
    const c = config.get()
    const all = app.get_monitors() as Gdk.Monitor[]
    const targets = c.enabled ? (c.monitors === "all" ? all : all.slice(0, 1)) : []
    const next = targets.length ? `${c.position}|${c.mode === "always"}|${targets.map((m) => m.get_connector()).join(",")}` : ""
    if (next === key && targets.length === shownOn.length && targets.every((m, i) => m === shownOn[i])) return
    key = next
    shownOn = targets
    teardowns.forEach((t) => t())
    teardowns = targets.map((m) => createDock(c, m))
  }
  config.subscribe(sync)
  let timer = 0
  const list = Gdk.Display.get_default()?.get_monitors() as unknown as { connect(signal: string, f: () => void): number } | undefined
  list?.connect("items-changed", () => {
    if (timer) GLib.source_remove(timer)
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, REBUILD_DELAY, () => {
      timer = 0
      sync()
      return GLib.SOURCE_REMOVE
    })
  })
  sync()
}
