import GLib from "gi://GLib"
import { createState } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import { bloomBadge, bloomHead, bloomRow, bloomSwitchRow, setTone, toneOfIcon } from "../common/bloom"
import { glassMenu, menuSep } from "../common/glassMenu"
import { config, update } from "./store.ts"
import { actionsOf, activeAddress, closeApp, focusWindow, gatherApp, hideApp, items, killApp, launchAction, minimize, refresh } from "./service.ts"
import { buildSettings } from "./Settings.tsx"
import { iconFor } from "./textures.ts"
import { menuPoint } from "./menuModel.ts"
import type { Position, Rect } from "./types.ts"

// The dock's context menu (and, with no app key, the settings page): one glass menu (core.glass-menu), refilled on every open. It hangs from a 1px
// anchor box placed in the dock's overlay at the icon's edge (a popover can't parent to the strip).

type Opts = {
  overlay: Gtk.Overlay
  position: Position
  /** how far from the dock's screen edge its icons can reach */
  extent: () => number
  onOpen: () => void
  onClose: () => void
  onShowAll: (key: string) => void
}

const SIDE = { bottom: Gtk.PositionType.TOP, left: Gtk.PositionType.RIGHT, right: Gtk.PositionType.LEFT }
const GAP = 8

/** long window titles must not widen the panel */
function clip(w: Gtk.Widget) {
  if (w instanceof Gtk.Label && !w.has_css_class("icon")) {
    w.set_ellipsize(3)
    w.set_max_width_chars(24)
  }
  for (let c = w.get_first_child(); c; c = c.get_next_sibling()) clip(c)
}

export class DockMenu {
  private o: Opts
  private anchor: Gtk.Box
  private pop: Gtk.Popover
  private panel: Gtk.Box
  private fill: (children: Gtk.Widget[]) => void
  private choose: (act: () => void) => void
  private over = new Gtk.Overlay() // carries the app's badge over the card's edge
  private alt = false
  private force = createState(false)
  private titles = new Map<string, (title: string) => void>()
  private opening = 0
  private at: Rect = { x: 0, y: 0, w: 0, h: 0 }
  isOpen = false

  constructor(o: Opts) {
    this.o = o
    this.anchor = new Gtk.Box({ halign: Gtk.Align.START, valign: Gtk.Align.START, canTarget: false, focusable: false })
    this.anchor.set_size_request(1, 1)
    o.overlay.add_overlay(this.anchor)

    const menu = glassMenu({
      width: 264,
      from: o.position,
      position: SIDE[o.position],
      wrap: (card) => {
        this.over.set_child(card)
        return this.over
      },
    })
    this.pop = menu.pop
    this.panel = menu.panel
    this.fill = menu.fill
    this.choose = menu.choose
    this.panel.add_css_class("dock-menu")
    this.pop.add_css_class("dock-menu-pop")
    this.pop.set_parent(this.anchor)
    this.pop.connect("closed", () => {
      if (!this.isOpen) return
      this.isOpen = false
      this.o.onClose()
    })
    // Alt turns Quit into Force Quit while the menu is open
    const keys = new Gtk.EventControllerKey()
    keys.connect("modifiers", (_c, state: Gdk.ModifierType) => {
      this.setAlt(!!(state & Gdk.ModifierType.ALT_MASK))
      return false
    })
    const isAlt = (k: number) => k === Gdk.KEY_Alt_L || k === Gdk.KEY_Alt_R || k === Gdk.KEY_Meta_L || k === Gdk.KEY_Meta_R
    keys.connect("key-pressed", (_c, k: number) => (isAlt(k) && this.setAlt(true), false))
    keys.connect("key-released", (_c, k: number) => isAlt(k) && this.setAlt(false))
    this.pop.add_controller(keys)
  }

  /** `key`: an app's key, or null for the placeholder (separator, empty dock). `at`: icon rect in overlay coords */
  open(key: string | null, at: Rect, alt = false) {
    const ticket = ++this.opening
    this.setAlt(alt)
    this.at = at
    this.build(key)
    this.place(at)
    const cold = !this.anchor.get_mapped()
    this.isOpen = true
    this.o.onOpen()
    // the hold maps a hidden dock; its layer surface needs a moment before a popup can grab
    if (!cold) this.pop.popup()
    else
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
        if (this.isOpen && ticket === this.opening) {
          this.place(at) // the overlay may have had no size before
          this.pop.popup()
        }
        return GLib.SOURCE_REMOVE
      })
    // the menu shows what we have; a fresh query then corrects the window titles
    if (key)
      refresh().then(
        () => ticket === this.opening && this.isOpen && this.retitle(key),
        () => {},
      )
  }

  close() {
    this.opening++
    this.pop.popdown()
  }

  dispose() {
    this.opening++
    this.pop.unparent()
    this.o.overlay.remove_overlay(this.anchor)
  }

  private place(r: Rect) {
    const { position, overlay, extent } = this.o
    const p = menuPoint(position, r, overlay.get_width(), overlay.get_height(), extent(), GAP)
    this.anchor.marginStart = Math.max(0, Math.round(p.x))
    this.anchor.marginTop = Math.max(0, Math.round(p.y))
  }

  private setAlt(on: boolean): boolean {
    if (on === this.alt) return on
    this.alt = on
    this.force[1](on)
    return on
  }

  // ---------- content ----------

  private app(key: string) {
    const item = items.get().find((i) => i.kind === "app" && i.key === key)
    return item?.kind === "app" ? item.app : null
  }

  private retitle(key: string) {
    const app = this.app(key)
    if (app) for (const w of app.windows) this.titles.get(w.address)?.(w.title || app.name)
  }

  /** a row that closes the menu, then acts */
  private row(props: Parameters<typeof bloomRow>[0]): Gtk.Button {
    const b = bloomRow({
      ...props,
      onClick: () => this.choose(props.onClick),
    })
    clip(b)
    return b
  }

  private build(key: string | null) {
    this.titles.clear()
    const rows: Gtk.Widget[] = []
    const app = key ? this.app(key) : null
    if (!app) {
      // a separator or the empty dock: the dock's settings
      bloomBadge(this.over, this.panel, null)
      return this.fill([buildSettings()])
    }

    const gicon = iconFor(app)
    setTone(this.panel, toneOfIcon(gicon))
    const n = app.windows.length
    rows.push(bloomHead({ title: app.name, sub: n ? `${n} window${n === 1 ? "" : "s"} open` : "Not running" }))

    const focused = activeAddress.get()
    if (n) rows.push(menuSep())
    for (const w of app.windows) {
      const [title, setTitle] = createState(w.title || app.name)
      this.titles.set(w.address, setTitle)
      let lead: Gtk.Widget | undefined
      if (w.address !== focused) {
        lead = new Gtk.Box({ halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER, widthRequest: 18, heightRequest: 14 })
        lead.add_css_class("dock-menu-thumb")
      }
      rows.push(
        this.row({
          text: title,
          icon: lead ? undefined : "check",
          lead,
          sub: w.minimized ? "minimized" : `workspace ${w.workspaceId}`,
          onClick: () => focusWindow(w.address),
        }),
      )
    }

    rows.push(menuSep())
    for (const [id, name] of actionsOf(app.key))
      rows.push(this.row({ text: name, icon: "add", onClick: () => launchAction(app.key, id) }))

    const [pinned, setPinned] = createState(config.get().pinned.includes(app.key))
    const keep = bloomSwitchRow({
      text: "Keep in Dock",
      icon: "star",
      on: pinned,
      onToggle: (next) => {
        const others = config.get().pinned.filter((k) => k !== app.key)
        update({ pinned: next ? [...others, app.key] : others })
        setPinned(next)
      },
    })
    keep.set_sensitive(!app.key.startsWith("class:"))
    rows.push(keep)

    if (n) {
      rows.push(menuSep())
      rows.push(this.row({ text: "Show All Windows", icon: "grid_view", onClick: () => this.o.onShowAll(app.key) }))
      if (focused && app.windows.some((w) => w.address === focused))
        rows.push(this.row({ text: "Minimize", icon: "remove", onClick: () => minimize(focused).catch(console.error) }))
      if (app.windows.some((w) => !w.minimized))
        rows.push(this.row({ text: "Hide", icon: "visibility", onClick: () => hideApp(app.key).catch(console.error) }))
      rows.push(this.row({ text: "Gather Windows Here", icon: "select_window", onClick: () => gatherApp(app.key) }))
      const [force] = this.force
      rows.push(
        this.row({
          text: force((f) => (f ? "Force Quit" : "Quit")),
          icon: force((f) => (f ? "stop_circle" : "close")),
          onClick: () => (this.alt ? killApp(app.key) : closeApp(app.key)),
        }),
      )
    }

    this.fill(rows)
    bloomBadge(this.over, this.panel, new Gtk.Image({ gicon, pixelSize: 68 }))
  }
}
