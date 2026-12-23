import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { createState } from "ags"
import { config, update } from "./store.ts"
import AstalHyprland from "gi://AstalHyprland"
import { coverage, windows } from "./service.ts"
import { fire, step, type HideState } from "./hideModel.ts"
import { metricsFor, thickness } from "./layoutModel.ts"
import { overlapped } from "./overlapModel.ts"
import { editing } from "../desktop/state"
import { onDesk } from "../../service/desk"
import { focusMode } from "../../service/focusMode"
import type { DockController } from "./controller.ts"
import type { Mode } from "./types.ts"

// When the dock is on screen. hideModel decides; this owns its state, the one timer and the
// edge trigger. Hyprland animates the layer in and out (hypr/conf/shell.lua).

/** space the dock takes at the bottom, for layers that ignore exclusive zones (OSD, screenshot bar) */
const [inset, setInset] = createState(0)
export const dockInset = inset
// one entry per dock window (one per monitor in "all"): the layers that read the inset can't tell which monitor they are on
const insets = new Map<Visibility, number>()
const publishInset = () => setInset(Math.max(0, ...insets.values()))

type Opts = {
  win: Gtk.Window
  edge: Gtk.Window | null // the 2px trigger; none in "always"
  monitorName: string
  controller: DockController
  position: "bottom" | "left" | "right"
}

export class Visibility {
  private o: Opts
  private state: HideState
  private timer = 0
  private inEdge = false
  private inDock = false
  private edgeIdle = 0
  private holds = new Set<string>()
  private forcedHide = false
  private disposed = false
  /** keyboard mode may not go on: the dock is, or is about to be, off screen */
  onBlocked: (() => void) | null = null
  private mode: Mode
  private unsub: (() => void)[] = []

  constructor(o: Opts) {
    this.o = o
    this.mode = config.get().mode
    this.state = { visible: false, pending: null }
    this.state = { visible: this.wantsNow(), pending: null }
    this.apply()

    const dockMotion = new Gtk.EventControllerMotion()
    dockMotion.connect("enter", () => this.setDock(true))
    dockMotion.connect("leave", () => this.setDock(false))
    o.win.add_controller(dockMotion)
    // a drag over the dock sends no pointer motion: its own enter and leave say where it is
    const dockDrop = new Gtk.DropControllerMotion()
    dockDrop.connect("enter", () => this.setDock(true))
    dockDrop.connect("leave", () => this.setDock(false))
    o.win.add_controller(dockDrop)

    if (o.edge) {
      const motion = new Gtk.EventControllerMotion()
      motion.connect("enter", () => this.setEdge(true))
      motion.connect("leave", () => this.edgeLeft())
      o.edge.add_controller(motion)
      // a file dragged to the edge reveals the dock too
      const drop = new Gtk.DropControllerMotion()
      drop.connect("enter", () => this.setEdge(true))
      drop.connect("leave", () => this.edgeLeft())
      o.edge.add_controller(drop)
    }

    this.unsub.push(coverage.subscribe(() => this.refresh()), config.subscribe(() => this.refresh()), editing.subscribe(() => this.refresh()), onDesk.subscribe(() => this.refresh()), focusMode.subscribe(() => this.refresh()), windows.subscribe(() => this.holds.has("keyboard") && this.refresh()))
  }

  get visible() {
    return this.state.visible
  }

  private ctx() {
    const cov = coverage.get()[this.o.monitorName]
    return {
      mode: config.get().mode as Mode,
      overlapped: !!cov && overlapped(cov.rects, this.o.controller.restBody()),
      fullscreen: cov?.fullscreen ?? false,
      blocked: editing.get() || onDesk.get() || this.forcedHide,
      focus: focusMode.get(),
      inEdge: this.inEdge,
      inDock: this.inDock,
      held: this.holds.size > 0,
    }
  }

  private wantsNow() {
    const r = step(this.state, this.ctx())
    return r.state.visible
  }

  /** an input changed: let the reducer decide */
  refresh() {
    if (this.disposed) return // a subscriber list can outlive its unsubscribe by one notification
    // another mode is a fresh start: a forced show or hide belongs to the old one
    if (config.get().mode !== this.mode) {
      this.mode = config.get().mode
      this.forcedHide = false
      this.holds.delete("ipc")
    }
    if (this.holds.has("keyboard") && !this.canFocus()) this.onBlocked?.()
    const r = step(this.state, this.ctx())
    if (r.timer !== "keep") this.clear()
    if (typeof r.timer === "number") {
      this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, r.timer, () => {
        this.timer = 0
        this.state = fire(this.state)
        this.apply()
        return GLib.SOURCE_REMOVE
      })
    }
    this.state = r.state
    this.apply()
  }

  private clear() {
    if (this.timer) GLib.source_remove(this.timer)
    this.timer = 0
  }

  private apply() {
    const { win, controller, position } = this.o
    if (win.visible !== this.state.visible) {
      // appear at rest, whatever the pointer was doing when it went
      controller.reset()
      win.visible = this.state.visible
    }
    if (position === "bottom" && this.state.visible) {
      const size = controller.restSize()
      insets.set(this, metricsFor(size).edge + thickness(size))
    } else insets.set(this, 0)
    publishInset()
  }

  private setDock(on: boolean) {
    this.inDock = on
    this.refresh()
  }

  private setEdge(on: boolean) {
    this.inEdge = on
    if (on) this.forcedHide = false // pointing at the edge asks for it
    this.refresh()
  }

  // when the dock maps under the pointer the trigger gets `leave` before the dock's `enter`:
  // look again once the dock's enter has been processed
  private edgeLeft() {
    if (this.edgeIdle) return
    this.edgeIdle = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
      this.edgeIdle = 0
      this.inEdge = false
      this.refresh()
      return GLib.SOURCE_REMOVE
    })
  }

  hold(reason: string, on: boolean) {
    on ? this.holds.add(reason) : this.holds.delete(reason)
    this.refresh()
  }

  /** false on the Desk, in edit or focus mode and under a fullscreen window: nobody would see the selection */
  private canFocus(): boolean {
    if (this.forcedHide || editing.get() || onDesk.get() || focusMode.get()) return false
    const m = AstalHyprland.get_default().get_monitors().find((m) => m.name === this.o.monitorName)
    const shown = [m?.activeWorkspace?.id, m?.specialWorkspace?.id]
    return !windows.get().some((w) => w.covering && shown.includes(w.workspaceId))
  }

  /** keep the dock up for keyboard mode; asked for, so it undoes `dock hide`. False: it can't be up */
  holdKeyboard(): boolean {
    this.forcedHide = false
    if (!this.canFocus()) return false
    this.hold("keyboard", true)
    if (!this.state.visible) this.hold("keyboard", false)
    return this.state.visible
  }

  show() {
    this.forcedHide = false
    this.hold("ipc", true)
  }

  hide() {
    this.holds.delete("ipc")
    this.forcedHide = true
    this.refresh()
  }

  dispose() {
    this.disposed = true
    this.clear()
    if (this.edgeIdle) GLib.source_remove(this.edgeIdle)
    this.unsub.forEach((u) => u())
    insets.delete(this)
    publishInset()
  }
}

// every dock window's Visibility: holds and IPC reach all of them
const all = new Set<Visibility>()
export function addVisibility(v: Visibility): () => void {
  all.add(v)
  return () => all.delete(v)
}

/** `ags request dock show|hide|toggle|hiding` */
export function visibilityRequest(cmd: string): string {
  const c = config.get()
  if (cmd === "hiding") {
    update({ mode: c.mode === "autohide" ? (previous === "autohide" ? "dodge" : previous) : "autohide" })
    return "ok"
  }
  if (cmd === "show") {
    all.forEach((v) => v.show())
    return all.size ? "ok" : "error: no dock"
  }
  if (cmd === "hide") {
    if (c.mode === "always") update({ mode: "autohide" })
    else all.forEach((v) => v.hide())
    return "ok"
  }
  if (cmd === "toggle") {
    if (!all.size) return "error: no dock"
    return visibilityRequest([...all].some((v) => v.visible) ? "hide" : "show")
  }
  return "error: unknown command"
}

let previous: Mode = config.get().mode
config.subscribe(() => {
  const m = config.get().mode
  if (m !== "autohide") previous = m
})
