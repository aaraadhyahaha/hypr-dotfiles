import GLib from "gi://GLib"
import type Gio from "gi://Gio"
import type AstalTray from "gi://AstalTray?version=0.1"
import type { Menu } from "../menu/types"
import { bareAction, plainLabel } from "../modules/trayMenuModel"
import { trayRows, type TrayNode } from "./trayRowsModel"

// A tray app's own menu (dbusmenu) as rows for the bar's menus: read from the item's GMenuModel and its
// actions, as modules/trayMenu.ts does for the glass one.

const WAIT = 1000 // ms an app gets to send its first rows (not a motion duration)
const SIGNALS = ["action-added", "action-removed", "action-enabled-changed", "action-state-changed"]

type Source = { connect(signal: string, f: () => void): number; disconnect(id: number): void }

function text(m: Gio.MenuModel, i: number, name: string) {
  const v = m.get_item_attribute_value(i, name, null)
  return v?.is_of_type(new GLib.VariantType("s")) ? v.get_string()[0] : ""
}

function read(model: Gio.MenuModel, group: Gio.ActionGroup | null): TrayNode[] {
  const nodes: TrayNode[] = []
  for (let i = 0; i < model.get_n_items(); i++) {
    const section = model.get_item_link(i, "section")
    if (section) {
      nodes.push({ kind: "sep" }, ...read(section, group), { kind: "sep" })
      continue
    }
    const label = plainLabel(text(model, i, "label"))
    if (!label) continue
    const submenu = model.get_item_link(i, "submenu")
    if (submenu) {
      nodes.push({ kind: "sub", label, action: bareAction(text(model, i, "submenu-action")), nodes: () => read(submenu, group) })
      continue
    }
    const action = bareAction(text(model, i, "action"))
    const known = !!action && !!group?.has_action(action)
    // the app hid it: its action is gone
    if (!known && text(model, i, "hidden-when") === "action-missing") continue
    const state = known ? group!.get_action_state(action) : null
    const target = model.get_item_attribute_value(i, "target", null)
    const checked = !state ? null : target ? state.equal(target) : state.is_of_type(new GLib.VariantType("b")) ? state.get_boolean() : null
    nodes.push({ kind: "item", label, action, enabled: known && group!.get_action_enabled(action), checked })
  }
  return nodes
}

/** `close`: closes this menu, when the app never sends any rows */
export function trayMenu(item: AstalTray.TrayItem, close: () => void): Menu {
  const open = new Set<string>() // the submenus the app has been told are open
  let waiting = 0

  const tell = (action: string, shown: boolean) => {
    const group = item.actionGroup
    if (action && group?.has_action(action)) group.change_action_state(action, GLib.Variant.new_boolean(shown))
  }
  const rows = () => {
    const model = item.menuModel
    if (!model) return []
    return trayRows(read(model, item.actionGroup), {
      pick(action) {
        const group = item.actionGroup
        const takes = group?.get_action_parameter_type(action)
        // the only actions with a parameter are radio items, whose target is "selected"
        group?.activate_action(action, takes ? GLib.Variant.new_string("selected") : null)
      },
      shown(action, on) {
        if (on) {
          open.add(action)
          tell(action, true) // the app fills it now
        } else {
          // the ones inside it were opened along with it
          for (const a of open) tell(a, false)
          open.clear()
        }
        rewire?.()
      },
    })
  }

  let rewire: (() => void) | null = null
  function watch(changed: () => void) {
    let wired: [Source, number][] = []
    let queued = 0
    const on = (o: Source, signal: string) => wired.push([o, o.connect(signal, queue)])
    const drop = () => {
      for (const [o, id] of wired) o.disconnect(id)
      wired = []
    }
    // every model on screen: sections, and the open submenu with what is inside it
    function wire(model: Gio.MenuModel, inside: boolean) {
      on(model as unknown as Source, "items-changed")
      for (let i = 0; i < model.get_n_items(); i++) {
        const section = model.get_item_link(i, "section")
        if (section) wire(section, inside)
        const submenu = model.get_item_link(i, "submenu")
        if (!submenu) continue
        const action = bareAction(text(model, i, "submenu-action"))
        if (inside && !open.has(action)) {
          open.add(action)
          tell(action, true)
        }
        if (open.has(action)) wire(submenu, true)
      }
    }
    const wireAll = () => {
      drop()
      if (item.menuModel) wire(item.menuModel, false)
      if (item.actionGroup) for (const s of SIGNALS) on(item.actionGroup as unknown as Source, s)
      on(item as unknown as Source, "notify::menu-model")
    }
    // one pass for a burst of changes
    function queue() {
      queued ||= GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        queued = 0
        wireAll()
        changed()
        return GLib.SOURCE_REMOVE
      })
    }
    wireAll()
    rewire = queue
    return () => {
      rewire = null
      if (queued) GLib.source_remove(queued)
      drop()
    }
  }

  const stopWaiting = () => {
    if (waiting) GLib.source_remove(waiting)
    waiting = 0
  }
  return {
    kind: "menu",
    rows,
    watch,
    onOpen() {
      stopWaiting()
      item.about_to_show()
      // an empty menu is not on screen, but it would keep the keyboard
      waiting = GLib.timeout_add(GLib.PRIORITY_DEFAULT, WAIT, () => {
        waiting = 0
        if (!rows().length) close()
        return GLib.SOURCE_REMOVE
      })
    },
    onClose: stopWaiting,
  }
}
