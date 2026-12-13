import GLib from "gi://GLib"
import { Gdk, Gtk } from "ags/gtk4"
import { Motion, onShow, riserFor } from "../common/motion"
import GlassSurface from "../common/GlassSurface"
import { config, update } from "./store.ts"
import { actionsOf, activeAddress, closeApp, focusWindow, gatherApp, items, killApp, launchAction, refresh } from "./service.ts"
import { buildSettings } from "./Settings.tsx"
import type { Position, Rect } from "./types.ts"

// The dock's context menu (and, with no app key, the settings page): one popover, its content rebuilt on every open. It hangs from a 1px
// anchor box placed in the dock's overlay at the icon's edge (a popover can't parent to the strip).

type Row = { text: string; check?: boolean; disabled?: boolean; sub?: string; stay?: boolean; ref?: (l: Gtk.Label) => void; onClick: () => void }

type Opts = {
  overlay: Gtk.Overlay
  position: Position
  onOpen: () => void
  onClose: () => void
}

const SIDE = { bottom: Gtk.PositionType.TOP, left: Gtk.PositionType.RIGHT, right: Gtk.PositionType.LEFT }
const GAP = 4

export class DockMenu {
  private o: Opts
  private anchor: Gtk.Box
  private pop: Gtk.Popover
  private stack: Gtk.Stack
  private alt = false
  private quit: Gtk.Label | null = null
  private opening = 0
  isOpen = false

  constructor(o: Opts) {
    this.o = o
    this.anchor = new Gtk.Box({ halign: Gtk.Align.START, valign: Gtk.Align.START, canTarget: false, focusable: false })
    this.anchor.set_size_request(1, 1)
    o.overlay.add_overlay(this.anchor)

    this.stack = new Gtk.Stack({ transitionType: Gtk.StackTransitionType.NONE, hhomogeneous: false, vhomogeneous: false })
    const body = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL })
    body.add_css_class("menu")
    body.add_css_class("dock-menu")
    body.append(this.stack)
    const motion = new Motion({ origin: o.position === "bottom" ? "bottom" : "center" })
    motion.append(GlassSurface({ mode: "regular", children: body as unknown as JSX.Element }) as Gtk.Widget)

    this.pop = new Gtk.Popover({ hasArrow: false, position: SIDE[o.position] })
    this.pop.add_css_class("qs-pop")
    this.pop.add_css_class("dock-menu-pop")
    this.pop.set_child(motion)
    this.pop.set_parent(this.anchor)
    onShow(this.pop, motion, riserFor(o.position))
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
    const show = () => {
      if (ticket !== this.opening) return
      this.alt = alt
      this.build(key)
      this.place(at)
      const cold = !this.anchor.get_mapped()
      this.isOpen = true
      this.o.onOpen()
      // the hold maps a hidden dock; its layer surface needs a moment before a popup can grab
      if (!cold) this.pop.popup()
      else
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
          if (this.isOpen && ticket === this.opening) this.pop.popup()
          return GLib.SOURCE_REMOVE
        })
    }
    // titles come from a fresh query, not whatever the last event burst left
    if (key) refresh().then(show, show)
    else show()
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
    const { position } = this.o
    const x = position === "bottom" ? r.x + r.w / 2 : position === "left" ? r.x + r.w + GAP : r.x - GAP
    const y = position === "bottom" ? r.y - GAP : r.y + r.h / 2
    this.anchor.marginStart = Math.round(x)
    this.anchor.marginTop = Math.round(y)
  }

  private setAlt(on: boolean): boolean {
    if (on === this.alt) return on
    this.alt = on
    this.quit?.set_label(on ? "Force Quit" : "Quit")
    return on
  }

  // ---------- content ----------

  private clear() {
    let c = this.stack.get_first_child()
    while (c) {
      const n = c.get_next_sibling()
      this.stack.remove(c)
      c = n
    }
    this.quit = null
  }

  private page(name: string, rows: (Gtk.Widget | null)[]) {
    const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2 })
    for (const r of rows) r && box.append(r)
    this.stack.add_named(box, name)
  }

  private title(text: string) {
    const l = new Gtk.Label({ label: text, xalign: 0 })
    l.add_css_class("dock-menu-title")
    return l
  }

  private sep() {
    const s = new Gtk.Separator({ orientation: Gtk.Orientation.HORIZONTAL })
    s.add_css_class("dock-menu-sep")
    return s
  }

  private row(r: Row): Gtk.Button {
    const b = new Gtk.Button()
    b.add_css_class("menu-item")
    const inner = new Gtk.Box({ spacing: 12 })
    const mark = new Gtk.Label({ label: r.check ? "check" : "" })
    mark.add_css_class("icon")
    mark.add_css_class("dock-menu-check")
    inner.append(mark)
    const text = new Gtk.Label({ label: r.text, xalign: 0, hexpand: true, ellipsize: 3, maxWidthChars: 28 })
    inner.append(text)
    r.ref?.(text)
    if (r.sub) {
      const s = new Gtk.Label({ label: r.sub })
      s.add_css_class("menu-key")
      inner.append(s)
    }
    b.set_child(inner)
    b.set_sensitive(!r.disabled)
    b.set_focusable(!r.disabled)
    b.connect("clicked", () => {
      if (!r.stay) this.pop.popdown()
      r.onClick()
    })
    return b
  }

  private build(key: string | null) {
    this.clear()
    const item = key ? items.get().find((i) => i.kind === "app" && i.key === key) : undefined
    if (!item || item.kind !== "app") {
      // a separator or the empty dock: the dock's settings
      this.stack.add_named(buildSettings(), "main")
      this.stack.set_visible_child_name("main")
      return
    }
    const app = item.app
    const focused = activeAddress.get()
    const wins = app.windows.map((w) =>
      this.row({
        text: w.title || app.name,
        check: w.address === focused,
        sub: w.minimized ? "minimized" : String(w.workspaceId),
        onClick: () => focusWindow(w.address),
      }),
    )
    const actions = actionsOf(app.key).map(([id, name]) => this.row({ text: name, onClick: () => launchAction(app.key, id) }))

    const quit = this.row({
      text: this.alt ? "Force Quit" : "Quit",
      ref: (l) => (this.quit = l),
      onClick: () => (this.alt ? killApp(app.key) : closeApp(app.key)),
    })
    const running = app.windows.length > 0
    const options = this.row({ text: "Options", sub: "›", stay: true, onClick: () => this.stack.set_visible_child_name("options") })
    const group = (...rows: (Gtk.Widget | null)[]) => (rows.some(Boolean) ? [this.sep(), ...rows] : [])

    this.page("main", [
      this.title(app.name),
      ...(wins.length ? [this.sep(), ...wins] : []),
      ...group(...actions),
      ...group(options),
      ...group(running ? this.row({ text: "Gather Windows Here", onClick: () => gatherApp(app.key) }) : null),
      ...group(running ? quit : null),
    ])
    const pinned = config.get().pinned.includes(app.key)
    this.page("options", [
      this.row({ text: "Back", sub: "‹", stay: true, onClick: () => this.stack.set_visible_child_name("main") }),
      this.sep(),
      this.row({
        text: "Keep in Dock",
        check: pinned,
        disabled: app.key.startsWith("class:"),
        onClick: () => update({ pinned: pinned ? config.get().pinned.filter((k) => k !== app.key) : [...config.get().pinned, app.key] }),
      }),
    ])
    this.stack.set_visible_child_name("main")
  }
}
