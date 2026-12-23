import GLib from "gi://GLib"
import AstalHyprland from "gi://AstalHyprland"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { TIMING } from "./configModel.ts"
import { activeAddress, items } from "./service.ts"
import { jump, keyCommand, move, reselect, typed, type Typed } from "./keyboardModel.ts"
import type { DockController } from "./controller.ts"
import type { Visibility } from "./visibility.ts"
import type { Position } from "./types.ts"

// Keyboard mode (`ags request dock focus`): the dock's window takes the keyboard, the arrows move a
// selection that magnifies like a pointer. Every way out goes through leave().

type Opts = { win: Astal.Window; catcher: Gtk.Window; controller: DockController; vis: Visibility; position: Position }

const NOTHING: Typed = { text: "", at: -Infinity }

export class DockKeyboard {
  active = false
  private o: Opts
  private keys: string[] = []
  private typing = NOTHING
  private focused = false // the window has had the keyboard since entering
  private entryAddress: string | null = null
  private cleanup: (() => void)[] = []

  constructor(o: Opts) {
    this.o = o
    const { win, catcher, controller, vis } = o
    // on release: unmapping on the press would hand the release to the window underneath
    const click = new Gtk.GestureClick({ button: 0 })
    click.connect("released", () => this.leave())
    catcher.add_controller(click)
    const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
    keys.connect("key-pressed", (_c, val: number, _code, state: Gdk.ModifierType) => this.pressed(val, state))
    win.add_controller(keys)
    // something else took the keyboard (the launcher, a screenshot)
    const lost = win.connect("notify::is-active", () => {
      if (!this.active) return
      if (win.isActive) this.focused = true
      else if (this.focused) this.leave()
    })
    const hypr = AstalHyprland.get_default()
    const ws = hypr.connect("notify::focused-workspace", () => this.leave())
    // a click on a window, or a new one: the user has moved on
    const unsub = activeAddress.subscribe(() => {
      const a = activeAddress.get()
      if (this.active && a !== null && a !== this.entryAddress) this.leave()
    })
    controller.onPress = () => this.leave()
    controller.onPointerAway = () => this.leave()
    controller.onItems = () => this.itemsChanged()
    vis.onBlocked = () => this.leave()
    this.cleanup = [() => win.disconnect(lost), () => hypr.disconnect(ws), unsub]
  }

  /** false: the dock can't be on screen here, so the keyboard stays where it is */
  enter(): boolean {
    const { win, controller, vis } = this.o
    if (controller.frozen || controller.dragging) return false
    const rows = controller.selectable()
    if (!rows.length || !vis.holdKeyboard()) return false
    this.active = true
    this.focused = false
    this.typing = NOTHING
    this.keys = rows.map((r) => r.key)
    this.entryAddress = activeAddress.get()
    const focused = items.get().find((i) => i.kind === "app" && i.app.windows.some((w) => w.address === this.entryAddress))
    controller.select(focused && this.keys.includes(focused.key) ? focused.key : this.keys[0])
    win.keymode = Astal.Keymode.EXCLUSIVE
    this.o.catcher.visible = true
    return true
  }

  /** hand the keyboard back. `keepShape`: a menu is about to open on the selection */
  leave(keepShape = false) {
    if (!this.active) return
    this.active = false
    this.o.win.keymode = Astal.Keymode.NONE
    this.o.catcher.visible = false
    if (!keepShape) this.o.controller.select(null)
    this.o.vis.hold("keyboard", false)
  }

  private itemsChanged() {
    if (!this.active) return
    const after = this.o.controller.selectable().map((r) => r.key)
    const next = reselect(this.keys, after, this.o.controller.selected)
    this.keys = after
    if (next === null) this.leave()
    else this.o.controller.keepSelected(next)
  }

  private pressed(val: number, state: Gdk.ModifierType): boolean {
    if (!this.active) return false
    const { controller, position } = this.o
    const rows = controller.selectable()
    const at = Math.max(0, rows.findIndex((r) => r.key === controller.selected))
    const command = keyCommand(position, Gdk.keyval_name(val) ?? "")
    if (command === "leave") this.leave()
    else if (command === "open" || command === "menu") this.act(rows[at], command, state)
    else if (command) controller.select(rows[move(rows.length, at, command)].key)
    else {
      const code = Gdk.keyval_to_unicode(val)
      const shortcut = state & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.ALT_MASK | Gdk.ModifierType.SUPER_MASK)
      if (code > 32 && !shortcut) {
        this.typing = typed(this.typing, String.fromCodePoint(code), GLib.get_monotonic_time() / 1000, TIMING.typeahead)
        controller.select(rows[jump(rows.map((r) => r.name), at, this.typing.text)].key)
      }
    }
    return true
  }

  /** Enter is a left click, the menu key a right click. The keyboard goes back first, so a window it focuses keeps it */
  private act(row: ReturnType<DockController["selectable"]>[number] | undefined, command: "open" | "menu", state: Gdk.ModifierType) {
    if (!row) return this.leave()
    const { controller } = this.o
    const menu = command === "menu"
    // a stack's files open in the menu's card, a moment later
    const card = menu || row.item.kind === "stack"
    this.leave(true)
    controller.activate(
      row.key,
      {
        button: menu ? "right" : "left",
        shift: !menu && !!(state & Gdk.ModifierType.SHIFT_MASK),
        ctrl: !menu && !!(state & Gdk.ModifierType.CONTROL_MASK),
      },
      !!(state & Gdk.ModifierType.ALT_MASK),
    )
    if (!card && !controller.frozen) controller.select(null)
  }

  dispose() {
    this.leave()
    this.cleanup.forEach((f) => f())
    const { controller, vis } = this.o
    controller.onPress = controller.onPointerAway = controller.onItems = null
    vis.onBlocked = null
  }
}
