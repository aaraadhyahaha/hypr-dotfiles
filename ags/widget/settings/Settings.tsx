import app from "ags/gtk4/app"
import { Gdk, Gtk } from "ags/gtk4"
import GObject from "gi://GObject"
import GdkWayland from "gi://GdkWayland?version=4.0"
import { timeout } from "ags/time"
import { MOTION } from "../common/motion"
import { hyprDispatch } from "../../service/hypr"
import { setOpener } from "./open"
import { PAGES, SECTIONS } from "./pages"
import type { Page } from "./types"
import { buildGroup, hairline, sign, text } from "./rows"
import { search } from "./settingsModel"

// The Settings app: an ordinary window of the running shell, so opening it starts no process. It is
// built the first time it opens and only hidden after that; each page is built when first shown.
// Nothing in it animates except its switches.

const APP_ID = "ags-settings" // its window class in Hyprland
const { VERTICAL } = Gtk.Orientation

let win: Gtk.Window | null = null
let goTo: (id: string) => void = () => {}

const COLUMN = 600 // the rows and the padding beside them (_settings.scss .set-body)

// holds `body` in the middle, as wide as COLUMN where there is room, whatever is in it. A bare widget:
// GTK asks a layout manager for the size instead of these, so a Box can't do it.
const Column = GObject.registerClass(
  { GTypeName: "SettingsColumn" },
  class extends Gtk.Widget {
    body: Gtk.Widget | null = null

    vfunc_get_request_mode() {
      return Gtk.SizeRequestMode.HEIGHT_FOR_WIDTH
    }

    vfunc_measure(orientation: Gtk.Orientation, forSize: number): [number, number, number, number] {
      const vertical = orientation === Gtk.Orientation.VERTICAL
      const [min, nat] = this.body!.measure(orientation, vertical && forSize > 0 ? Math.min(forSize, COLUMN) : forSize)
      return [min, vertical ? nat : Math.max(min, COLUMN), -1, -1]
    }

    vfunc_size_allocate(width: number, height: number) {
      const w = Math.min(width, COLUMN)
      const at = new Gdk.Rectangle({ x: Math.floor((width - w) / 2), y: 0, width: w, height })
      this.body!.size_allocate(at, -1)
    }
  },
)

function scroller(child: Gtk.Widget, cls: string) {
  const s = new Gtk.ScrolledWindow({ hscrollbarPolicy: Gtk.PolicyType.NEVER, vscrollbarPolicy: Gtk.PolicyType.EXTERNAL, child })
  s.add_css_class(cls)
  return s
}

function buildPage(page: Page): Gtk.Widget {
  const box = new Gtk.Box({ orientation: VERTICAL })
  box.append(text(page.title, "set-title"))
  if (page.head) box.append(page.head())
  page.groups.filter((g) => g.length).forEach((g) => box.append(buildGroup(g)))
  if (page.onShow) box.connect("map", page.onShow)
  if (page.onHide) box.connect("unmap", page.onHide)
  return box
}

function build(): Gtk.Window {
  let current: Page = PAGES[0]
  const built = new Map<string, Gtk.Widget>()
  const nav = new Map<string, Gtk.Button>()

  const body = new Gtk.Box({ orientation: VERTICAL })
  body.add_css_class("set-body")
  const column = new Column()
  column.body = body
  body.set_parent(column)
  const main = scroller(column, "set-main")
  main.set_hexpand(true)

  const show = (content: Gtk.Widget) => {
    const old = body.get_first_child()
    if (old === content) return
    if (old) body.remove(old)
    body.append(content)
    main.get_vadjustment().set_value(0)
  }
  const mark = (id: string | null) =>
    nav.forEach((b, k) => (k === id ? b.add_css_class("on") : b.remove_css_class("on")))

  const showPage = (page: Page) => {
    current = page
    if (!built.has(page.id)) built.set(page.id, buildPage(page))
    show(built.get(page.id)!)
    mark(page.id)
  }

  // the rows found are live controls, not links to their page
  const showHits = (q: string) => {
    const hits = search(PAGES, q)
    if (!hits) return showPage(current)
    const box = new Gtk.Box({ orientation: VERTICAL })
    box.add_css_class("set-hits")
    hits.forEach(({ page, rows }) => {
      const block = new Gtk.Box({ orientation: VERTICAL })
      block.add_css_class("set-hit")
      block.append(text(page.title, "set-head"))
      // two lists of one page look alike without their names
      block.append(buildGroup(rows, rows.filter((r) => r.kind === "list").length > 1))
      box.append(block)
    })
    if (!hits.length) {
      const none = text(`No setting matches “${q.trim()}”`, "set-none")
      none.set_xalign(0.5)
      box.append(none)
    }
    show(box)
    mark(null)
  }

  const entry = new Gtk.Entry({ placeholderText: "Search", hexpand: true })
  entry.connect("changed", () => showHits(entry.get_text()))
  const find = new Gtk.Box({ spacing: 8 })
  find.add_css_class("set-find")
  find.append(sign("search"))
  find.append(entry)

  const side = new Gtk.Box({ orientation: VERTICAL, spacing: 4 }) // so a hovered page never touches the current one
  side.append(find)
  const link = (page: Page) => {
    const inner = new Gtk.Box({ spacing: 8 })
    inner.append(sign(page.icon))
    inner.append(text(page.title, "set-nav-text"))
    const b = new Gtk.Button({ child: inner })
    b.add_css_class("set-nav")
    b.connect("clicked", () => {
      entry.set_text("")
      showPage(page)
    })
    nav.set(page.id, b)
    side.append(b)
  }
  SECTIONS.forEach((pages, i) => {
    if (i) side.append(hairline())
    pages.forEach(link)
  })

  const close = new Gtk.Button({ child: sign("close"), halign: Gtk.Align.END, valign: Gtk.Align.START, tooltipText: "Close" })
  close.add_css_class("set-close")
  const over = new Gtk.Overlay({ child: main })
  over.add_overlay(close)
  const root = new Gtk.Box()
  const aside = scroller(side, "set-side")
  aside.set_hexpand(false) // the search field's expand would reach it
  root.append(aside)
  root.append(over)

  const w = new Gtk.Window({ application: app, name: "settings", title: "Settings", decorated: false, child: root, hideOnClose: true })
  w.add_css_class("Settings")
  w.set_default_size(920, 620)
  close.connect("clicked", () => w.close())
  w.connect("map", () => {
    // GDK names a window after the shell when it maps; rename it before its first frame is sent
    const surface = w.get_surface()
    if (surface instanceof GdkWayland.WaylandToplevel) surface.set_application_id(APP_ID)
    entry.grab_focus()
    // after the first frames: some of these start a process, which holds the shell for ~3ms
    timeout(MOTION.fast, () => PAGES.forEach((p) => p.refresh?.()))
  })
  // opens as it was left, but never on an old search
  w.connect("hide", () => entry.set_text(""))

  const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  keys.connect("key-pressed", (_c, key: number, _code: number, mods: Gdk.ModifierType) => {
    if (key === Gdk.KEY_Escape) {
      if (entry.get_text()) entry.set_text("")
      else w.close()
      return true
    }
    if (key === Gdk.KEY_f && mods & Gdk.ModifierType.CONTROL_MASK) {
      entry.grab_focus()
      return true
    }
    return false
  })
  w.add_controller(keys)

  goTo = (id) => {
    const page = PAGES.find((p) => p.id === id)
    if (!page) return
    entry.set_text("")
    showPage(page)
  }

  showPage(current)
  return w
}

/** Super+comma: opens it, goes to it when it is open behind something, closes it when it has the focus */
export function toggleSettings() {
  win ??= build()
  if (!win.visible) return win.present()
  if (win.is_active) return win.close()
  focus()
}

setOpener((id) => {
  win ??= build()
  if (id) goTo(id)
  if (win.visible) focus()
  else win.present()
})

function focus() {
  hyprDispatch(`hl.dsp.focus({ window = "class:${APP_ID}" })`, ["focuswindow", `class:${APP_ID}`])
}

export const settingsWindow = () => win
