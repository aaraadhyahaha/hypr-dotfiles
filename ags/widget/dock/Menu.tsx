import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import { bloomBadge, bloomHead, bloomPills, bloomRow, bloomSwitchRow, setTone, toneOfIcon } from "../common/bloom"
import { glassMenu, menuSep, type GlassMenu } from "../common/glassMenu"
import { openPath, openTrash } from "../files/fileList.ts"
import { config, update } from "./store.ts"
import { actionsOf, activeAddress, classesOf, closeApp, focusWindow, gatherApp, hideApp, items, killApp, launchAction, minimize, refresh } from "./service.ts"
import { buildSettings } from "./Settings.tsx"
import { iconFor } from "./textures.ts"
import { ASSIGNABLE, assignedTo, withAssign } from "./assignModel.ts"
import { menuPoint } from "./menuModel.ts"
import { StackPage } from "./Stack.tsx"
import { patchStack, removeStack, stackAt } from "./stackModel.ts"
import { streamsOf, toggleMute } from "./audio.ts"
import { countTrash, emptyTrash, trashCount } from "./trash.ts"
import { emptyQuestion, itemsText } from "./trashModel.ts"
import type { Stack } from "./configModel.ts"
import type { Position, Rect } from "./types.ts"

// The dock's context menu (with no app key: the settings page; for a clicked stack: its files): one glass menu (core.glass-menu), refilled on every open. It hangs from a 1px
// anchor box placed in the dock's overlay at the icon's edge (a popover can't parent to the strip).

type Opts = {
  overlay: Gtk.Overlay
  position: Position
  /** how far from the dock's screen edge its icons can reach */
  extent: () => number
  onOpen: () => void
  onClose: () => void
  onShowAll: (key: string) => void
  /** the monitor's height, logical px */
  height: () => number
  scale: () => number
  /** a file is being dragged out of a stack: the dock stays, though the popover closed */
  onDrag: (on: boolean) => void
}

const SIDE = { bottom: Gtk.PositionType.TOP, left: Gtk.PositionType.RIGHT, right: Gtk.PositionType.LEFT }
const GAP = 8
const STACK_WAIT = 150 // ms a folder may take before its stack opens without the files
const STACK_FRAME = 200 // px around a stack's files: header, footer, the card's edges and the bar above
const STACK = "stack:" // how a stack's item key starts (itemsModel.ts)
const HOME = GLib.get_home_dir()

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
  private fill: GlassMenu["fill"]
  private choose: (act: () => void) => void
  private over = new Gtk.Overlay() // carries the app's badge over the card's edge
  private alt = false
  private force = createState(false)
  private titles = new Map<string, (title: string) => void>()
  private opening = 0
  private stack: StackPage | null = null // the stack on show
  private follow: () => void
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
    this.follow = menu.follow
    this.panel.add_css_class("dock-menu")
    this.pop.add_css_class("dock-menu-pop")
    this.pop.set_parent(this.anchor)
    this.pop.connect("closed", () => {
      if (!this.isOpen) return
      this.isOpen = false
      this.dropStack()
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
    this.build(key)
    this.present(ticket, at)
    // the menu shows what we have; a fresh query then corrects the window titles
    if (key && !key.startsWith(STACK))
      refresh().then(
        () => ticket === this.opening && this.isOpen && this.retitle(key),
        () => {},
      )
  }

  /** a stack was clicked: its files, as soon as the folder is read */
  async openStack(path: string, at: Rect) {
    const ticket = ++this.opening
    const stack = stackAt(config.get().stacks, path, HOME)
    if (!stack) return
    this.dropStack()
    const page = (this.stack = new StackPage(path, stack, {
      scale: this.o.scale,
      room: () => Math.max(120, this.o.height() - STACK_FRAME - (this.o.position === "bottom" ? this.o.extent() + GAP : 0)),
      fill: (children, keep) => this.fill(children, keep),
      choose: (act) => this.choose(act),
      close: () => this.close(),
      follow: () => this.follow(),
      onDrag: this.o.onDrag,
    }))
    bloomBadge(this.over, this.panel, null)
    setTone(this.panel, "slate")
    let late = 0
    const slow = new Promise<void>((go) => {
      late = GLib.timeout_add(GLib.PRIORITY_DEFAULT, STACK_WAIT, () => ((late = 0), go(), GLib.SOURCE_REMOVE))
    })
    await Promise.race([page.load(), slow])
    if (late) GLib.source_remove(late)
    if (ticket !== this.opening) return page.dispose()
    page.wait()
    this.present(ticket, at)
  }

  private dropStack() {
    this.stack?.dispose()
    this.stack = null
  }

  /** put the filled card on screen */
  private present(ticket: number, at: Rect) {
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
  }

  close() {
    this.opening++
    this.pop.popdown()
  }

  dispose() {
    this.opening++
    this.dropStack()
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
    this.dropStack()
    if (key?.startsWith(STACK)) return this.buildStack(key.slice(STACK.length))
    if (key === "trash") return this.buildTrash()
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

    const [atLogin, setAtLogin] = createState(config.get().openAtLogin.includes(app.key))
    const login = bloomSwitchRow({
      text: "Open at Login",
      icon: "play_arrow",
      on: atLogin,
      onToggle: (next) => {
        const others = config.get().openAtLogin.filter((k) => k !== app.key)
        update({ openAtLogin: next ? [...others, app.key] : others })
        setAtLogin(next)
      },
    })
    login.set_sensitive(!app.key.startsWith("class:"))
    rows.push(login, menuSep(), ...this.workspaceRows(app.key))

    const sound = streamsOf(app.key)
    if (n || sound) rows.push(menuSep())
    if (sound)
      rows.push(this.row({ text: sound.muted ? "Unmute" : "Mute", icon: sound.muted ? "volume_up" : "volume_off", onClick: () => toggleMute(app.key) }))
    if (n) {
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

  /** "Assign to Workspace": None and 1 to 9 as two rows of pills */
  private workspaceRows(key: string): Gtk.Widget[] {
    const classes = classesOf(key)
    const title = new Gtk.Label({ label: "Assign to Workspace", xalign: 0 })
    title.add_css_class("dock-menu-caption")
    title.add_css_class("bloom-muted")
    const value = config.as((c) => String(assignedTo(c.assign, classes) ?? 0))
    const all = [{ value: "0", text: "None" }, ...ASSIGNABLE.map((n) => ({ value: String(n), text: String(n) }))]
    const pills = (items: typeof all) => {
      const box = bloomPills({
        items,
        value,
        onPick: (v) => update({ assign: withAssign(config.get().assign, classes, Number(v) || null) }),
      })
      box.add_css_class("dock-menu-ws")
      return box
    }
    return [title, pills(all.slice(0, 5)), pills(all.slice(5))]
  }

  private buildTrash() {
    const n = trashCount.get()
    const gicon = new Gio.ThemedIcon({ name: n ? "user-trash-full" : "user-trash" })
    setTone(this.panel, toneOfIcon(gicon))
    const empty = bloomRow({ text: "Empty Trash…", onClick: () => this.confirmEmpty().catch(console.error) })
    empty.set_sensitive(n > 0)
    this.fill([bloomHead({ title: "Trash", sub: itemsText(n) }), menuSep(), this.row({ text: "Open", onClick: openTrash }), empty])
    bloomBadge(this.over, this.panel, new Gtk.Image({ gicon, pixelSize: 68 }))
  }

  /** the same card asks first. Cancel is the last row, where "Empty Trash…" was: a double click lands on it */
  private async confirmEmpty() {
    const ticket = this.opening
    const n = await countTrash()
    if (ticket !== this.opening || !this.isOpen) return
    if (!n) return this.close()
    const go = this.row({ text: "Empty Trash", onClick: () => emptyTrash() })
    go.add_css_class("dock-menu-danger")
    const cancel = bloomRow({ text: "Cancel", onClick: () => this.close() })
    this.fill([bloomHead({ title: "Empty Trash?", sub: emptyQuestion(n) }), menuSep(), go, cancel], true)
    cancel.grab_focus()
  }

  /** a stack's own menu: how it shows its files, and taking it off the dock */
  private buildStack(path: string) {
    const gicon = new Gio.ThemedIcon({ name: "folder-download" })
    setTone(this.panel, toneOfIcon(gicon))
    const set = (patch: Partial<Stack>) => update({ stacks: patchStack(config.get().stacks, path, HOME, patch) })
    const pills = (items: { value: string; text: string }[], now: (s: Stack | null) => string, onPick: (v: string) => void) =>
      bloomPills({ items, value: config.as((c) => now(stackAt(c.stacks, path, HOME))), onPick })
    this.fill([
      bloomHead({ title: GLib.path_get_basename(path) }),
      menuSep(),
      pills(
        [{ value: "grid", text: "Grid" }, { value: "list", text: "List" }],
        (s) => (s?.view === "list" ? "list" : "grid"),
        (v) => set({ view: v as Stack["view"] }),
      ),
      pills(
        [{ value: "modified", text: "Newest first" }, { value: "name", text: "By name" }],
        (s) => s?.sort ?? "modified",
        (v) => set({ sort: v as Stack["sort"] }),
      ),
      menuSep(),
      this.row({ text: "Open in Files", onClick: () => openPath(path) }),
      this.row({
        text: "Remove from Dock",
        onClick: () => update({ stacks: removeStack(config.get().stacks, path, HOME) }),
      }),
    ])
    bloomBadge(this.over, this.panel, new Gtk.Image({ gicon, pixelSize: 68 }))
  }
}
