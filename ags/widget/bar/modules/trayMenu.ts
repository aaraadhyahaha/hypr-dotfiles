import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalTray from "gi://AstalTray?version=0.1"
import { Gtk } from "ags/gtk4"
import { bloomRow, icon } from "../../common/bloom"
import { glassMenu, menuSep } from "../../common/glassMenu"
import type { GlassMode } from "../glass/glass"
import { bareAction, plainLabel, tidy } from "./trayMenuModel"

// A tray app's own menu (dbusmenu), drawn as the shell's glass menu. GtkPopoverMenu can't wear the
// glass, so the rows are read from the item's GMenuModel and its actions here. A submenu replaces
// the page, with a row at the top that leads back.

type Row =
  | { kind: "sep" }
  | {
      kind: "item"
      label: string
      action: string
      enabled: boolean
      checked: boolean | null // null: not a check or radio item
      submenu: boolean
      index: number // its submenu's place in `links`
    }
type Page = { model: Gio.MenuModel; title: string; action: string }

const MAX_HEIGHT = 560 // px; a longer menu scrolls
const WAIT = 1000 // ms an app gets to send its first rows (not a motion duration)

export function trayMenu(item: AstalTray.TrayItem, under: () => GlassMode) {
  const { pop, fill, choose, follow } = glassMenu({ width: 200, under })
  let pages: Page[] = [] // submenus gone into, outermost first
  let links: { model: Gio.MenuModel; action: string }[] = []
  let watched: [{ disconnect(id: number): void }, number][] = []
  let drawn = ""
  let depth = 0 // of the page last drawn
  let queued = 0
  let waiting = 0

  const text = (m: Gio.MenuModel, i: number, name: string) => {
    const v = m.get_item_attribute_value(i, name, null)
    return v?.is_of_type(new GLib.VariantType("s")) ? v.get_string()[0] : ""
  }

  const unwatch = () => {
    for (const [o, id] of watched) o.disconnect(id)
    watched = []
  }

  function read(model: Gio.MenuModel, group: Gio.ActionGroup | null): Row[] {
    watched.push([model, model.connect("items-changed", queue)])
    const rows: Row[] = []
    for (let i = 0; i < model.get_n_items(); i++) {
      const section = model.get_item_link(i, "section")
      if (section) {
        rows.push({ kind: "sep" }, ...read(section, group), { kind: "sep" })
        continue
      }
      const label = plainLabel(text(model, i, "label"))
      if (!label) continue
      const submenu = model.get_item_link(i, "submenu")
      if (submenu) {
        links.push({ model: submenu, action: bareAction(text(model, i, "submenu-action")) })
        rows.push({ kind: "item", label, action: "", enabled: true, checked: null, submenu: true, index: links.length - 1 })
        continue
      }
      const action = bareAction(text(model, i, "action"))
      const known = !!action && !!group?.has_action(action)
      // the app hid it: its action is gone
      if (!known && text(model, i, "hidden-when") === "action-missing") continue
      const state = known ? group!.get_action_state(action) : null
      const target = model.get_item_attribute_value(i, "target", null)
      const checked = !state ? null : target ? state.equal(target) : state.is_of_type(new GLib.VariantType("b")) ? state.get_boolean() : null
      rows.push({ kind: "item", label, action, enabled: known && group!.get_action_enabled(action), checked, submenu: false, index: -1 })
    }
    return rows
  }

  const openSubmenu = (action: string, shown: boolean) => {
    const group = item.actionGroup
    if (action && group?.has_action(action)) group.change_action_state(action, GLib.Variant.new_boolean(shown))
  }

  const go = (next: Page[]) => {
    for (const p of pages.slice(next.length)) openSubmenu(p.action, false)
    const into = next.length > pages.length ? next[next.length - 1] : null
    pages = next
    if (into) openSubmenu(into.action, true) // the app fills it now
    draw()
  }

  function rowOf(r: Extract<Row, { kind: "item" }>, checks: boolean) {
    let lead: Gtk.Widget | undefined
    if (checks) {
      lead = icon("check")
      lead.opacity = r.checked ? 1 : 0
    }
    const link = links[r.index]
    const b = bloomRow({
      text: r.label,
      lead,
      trail: r.submenu ? icon("chevron_right") : undefined,
      onClick: () => {
        if (r.submenu) return go([...pages, { model: link.model, title: r.label, action: link.action }])
        choose(() => {
          const group = item.actionGroup
          const takes = group?.get_action_parameter_type(r.action)
          // the only actions with a parameter are radio items, whose target is "selected"
          group?.activate_action(r.action, takes ? GLib.Variant.new_string("selected") : null)
        })
      },
    })
    b.set_sensitive(r.enabled)
    return b
  }

  // reads the page again; true when it has rows
  function draw(): boolean {
    unwatch()
    links = []
    const page = pages[pages.length - 1]
    const model = page?.model ?? item.menuModel
    const group = item.actionGroup
    if (!model) return false
    const rows = tidy(read(model, group))
    if (group)
      for (const sig of ["action-added", "action-removed", "action-enabled-changed", "action-state-changed"])
        watched.push([group, (group as unknown as { connect(s: string, f: () => void): number }).connect(sig, queue)])

    const sig = JSON.stringify([pages.length, page?.title, rows])
    if (sig === drawn) return rows.length > 0
    drawn = sig
    const same = depth === pages.length
    depth = pages.length
    const checks = rows.some((r) => r.kind === "item" && r.checked !== null)
    const list = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL })
    for (const r of rows) list.append(r.kind === "sep" ? menuSep() : rowOf(r, checks))
    const scroll = new Gtk.ScrolledWindow({
      child: list,
      hscrollbarPolicy: Gtk.PolicyType.NEVER,
      propagateNaturalHeight: true,
      propagateNaturalWidth: true,
      maxContentHeight: MAX_HEIGHT,
      maxContentWidth: 340,
    })
    scroll.vadjustment.connect("value-changed", follow)
    if (!page) fill([scroll], same)
    else {
      const back = bloomRow({ text: page.title, icon: "chevron_left", onClick: () => go(pages.slice(0, -1)) })
      back.add_css_class("menu-back")
      fill([back, menuSep(), scroll], same)
    }
    return rows.length > 0
  }

  // one redraw for a burst of changes
  function queue() {
    queued ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
      queued = 0
      if (draw() && waiting) show()
      return GLib.SOURCE_REMOVE
    })
  }

  const stopWaiting = () => {
    if (waiting) GLib.source_remove(waiting)
    waiting = 0
  }
  const show = () => {
    stopWaiting()
    pop.popup()
  }

  pop.connect("closed", () => {
    for (const p of pages) openSubmenu(p.action, false)
    pages = []
    unwatch()
  })
  const dispose = () => {
    stopWaiting()
    if (queued) GLib.source_remove(queued)
    queued = 0
    unwatch()
  }
  pop.connect("destroy", dispose)

  return {
    pop,
    open() {
      if (pop.visible || !item.menuModel) return
      stopWaiting()
      pages = []
      item.about_to_show()
      if (draw()) return show()
      // nothing to show yet: the app builds its menu on request
      waiting = GLib.timeout_add(GLib.PRIORITY_DEFAULT, WAIT, () => {
        waiting = 0
        unwatch()
        return GLib.SOURCE_REMOVE
      })
    },
  }
}
