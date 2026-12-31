import GLib from "gi://GLib"
import app from "ags/gtk4/app"
import { createState } from "ags"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { focusMode } from "../../../service/focusMode"
import { MENUBAR } from "../menubar/config"
import {
  hitTest, moveDoes, nextRow, nextTitle, placeMenu, placeSub, pressDoes, releaseDoes, scrollTo, typedRow, within,
  type Hit, type Level, type Point, type Rect, type Screen,
} from "./menuTrackModel"
import { HostLayout, MenuView, naturalSize } from "./view"
import type { Item, Menu, MenuHost, Panel, Row, Slot, Title } from "./types"
import { clamp01 } from "../../../service/values"

// The menu engine (bar.menu). Every menu is a widget in one full-screen transparent layer under the bar,
// which also catches the clicks outside: a Gtk.Popover would swallow the pointer and Hyprland would fade it.
// The pointer is followed from coordinates on both surfaces (they share an origin), because while a button
// is held the surface it was pressed in gets all motion. The rules themselves are in menuTrackModel.ts.

const BUTTONS =
  Gdk.ModifierType.BUTTON1_MASK | Gdk.ModifierType.BUTTON2_MASK | Gdk.ModifierType.BUTTON3_MASK |
  Gdk.ModifierType.BUTTON4_MASK | Gdk.ModifierType.BUTTON5_MASK
const WARM_MS = 1500 // panels are built this long after start, one per turn
const WHEEL_ROWS = 3 // a wheel notch

type Open = {
  slot: Slot
  opens: Menu | Panel
  view?: MenuView // a menu's
  sub?: { view: MenuView; item: Item }
  panel?: Gtk.Widget
  unwatch?: () => void
  gone?: () => void // stops listening for the title going away
}
type Peer = { close: () => void; cover: (on: boolean) => void }

// one menu at a time over all monitors; the other hosts only catch the press that closes it
const peers: Peer[] = []
let active: Peer | null = null

function guard<T>(what: string, f: () => T, otherwise: T): T {
  try {
    return f()
  } catch (e) {
    console.error(`menu bar: ${what} failed`, e)
    return otherwise
  }
}

export function createMenuHost(monitor: Gdk.Monitor): MenuHost {
  const [openId, setOpenId] = createState<string | null>(null)
  const { TOP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor
  const layout = new HostLayout()
  const layer = new Gtk.Box({ hexpand: true, vexpand: true })
  layer.set_layout_manager(layout)
  // GTK doesn't paint a window with nothing in it, so the last menu would stay on screen until the layer
  // goes: one all but clear pixel under the bar's corner is always there
  const speck = new Gtk.Box({ cssClasses: ["mb-speck"] })
  layout.places.set(speck, () => ({ x: 0, y: 0, w: 1, h: 1 }))
  layer.append(speck)
  const win = new Astal.Window({
    namespace: "menubar-host", name: "menubar-host", application: app, gdkmonitor: monitor, cssClasses: ["mb-host"],
    anchor: TOP | BOTTOM | LEFT | RIGHT, layer: Astal.Layer.TOP, exclusivity: Astal.Exclusivity.IGNORE,
    keymode: Astal.Keymode.NONE, visible: false, child: layer,
  })

  let bar: Gtk.Window | null = null
  let slots: Slot[] = []
  let cur: Open | null = null
  let held = 0 // the button that is down, 0: none
  let parting = false // closed by a press on this layer: it stays until the release, so nothing below gets that
  let last: Point = { x: -1, y: -1 }
  let aim: Point | null = null
  let drag: { x: number; w: number; slider: NonNullable<ReturnType<MenuView["control"]>>["control"]["slider"] } | null = null
  let stale = false // rows changed under a dragged slider
  let typed = ""
  const timers = { aim: 0, type: 0, read: 0 }
  const panels = new Map<Panel, Gtk.Widget>()

  const stop = (t: keyof typeof timers) => {
    if (timers[t]) GLib.source_remove(timers[t])
    timers[t] = 0
  }
  const after = (t: keyof typeof timers, ms: number, f: () => void) => {
    stop(t)
    timers[t] = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      timers[t] = 0
      f()
      return GLib.SOURCE_REMOVE
    })
  }

  // ── where things are
  const screen = (): Screen => {
    const g = monitor.get_geometry()
    return { w: g.width, h: g.height, top: MENUBAR.height, edge: MENUBAR.edge, scale: bar?.get_surface()?.get_scale() || monitor.get_scale() }
  }
  const span = (s: Slot): { x: number; w: number } => {
    const [ok, b] = bar ? s.widget.compute_bounds(bar) : [false, null]
    return ok && b ? { x: b.get_x(), w: b.get_width() } : { x: 0, w: 0 }
  }
  // hidden by its `visible`, dropped by the strip for want of room, or the whole bar is away
  const shown = (s: Slot) => s.widget.get_mapped()
  const slotOf = (id: string) => slots.find((s) => s.title.id === id)
  const menuBox = (natural = cur!.view!.size()): Rect => placeMenu(span(cur!.slot), cur!.slot.title.align ?? "left", natural, screen())
  const subBox = (natural = cur!.sub!.view.size()): Rect => {
    const box = menuBox(), row = cur!.view!.level(box).rows[cur!.view!.sel]
    return placeSub(box, row?.y ?? box.y, natural, screen(), MENUBAR.inset, MENUBAR.subOverlap)
  }
  const views = () => (cur?.view ? [cur.view, ...(cur.sub ? [cur.sub.view] : [])] : [])
  const boxOf = (depth: number) => (depth ? subBox() : menuBox())
  const levels = (): Level[] => views().flatMap((v, d) => (v.widget.visible ? [v.level(boxOf(d))] : []))
  const hit = (x: number, y: number): Hit => {
    const titles = slots.filter(shown).map((s) => ({ id: s.title.id, ...span(s) }))
    const panel = cur?.panel
    const at = hitTest(x, y, { height: MENUBAR.height, titles }, levels())
    if (panel && at.at === "out") {
      const [ok, b] = panel.compute_bounds(layer)
      if (ok && within({ x: b.get_x(), y: b.get_y(), w: b.get_width(), h: b.get_height() }, x, y)) return { at: "menu", depth: 0 }
    }
    return at
  }

  // ── opening and closing
  const putView = (v: MenuView, place: (natural: { w: number; h: number }) => Rect) => {
    layout.places.set(v.widget, (n) => place(v.size(n)))
    layer.append(v.widget)
  }
  const dropView = (v: MenuView) => {
    layout.places.delete(v.widget)
    layer.remove(v.widget)
    v.destroy()
  }
  const read = (rows: () => Row[]) => guard("reading a menu's rows", rows, [])

  function panelOf(p: Panel, slot: Slot): Gtk.Widget {
    let w = panels.get(p)
    if (!w) {
      w = p.build(host)
      w.visible = false
      layer.append(w)
      panels.set(p, w)
    }
    // the title may be another one after setTitles: look it up as it is placed
    const id = slot.title.id
    layout.places.set(w, (n) => {
      const s = slotOf(id) ?? slot
      return placeMenu(span(s), s.title.align ?? "left", n, screen())
    })
    return w
  }

  function fill(slot: Slot, opens: Menu | Panel) {
    const o: Open = { slot, opens }
    cur = o
    guard("onOpen", () => opens.onOpen?.(), undefined)
    if (cur !== o) return // it closed itself
    if (opens.kind === "panel") {
      o.panel = guard("building a panel", () => panelOf(opens, slot), undefined as Gtk.Widget | undefined)
      if (o.panel) o.panel.visible = true
    } else {
      o.view = new MenuView(opens.width)
      o.view.set(read(opens.rows))
      putView(o.view, (n) => menuBox(n))
      o.unwatch = guard("watch", () => opens.watch?.(changed), undefined)
    }
    listen(o)
  }

  // the title goes away while its menu is open. The strip may be swapping its widget: look again in a moment
  function listen(o: Open) {
    o.gone?.()
    const w = o.slot.widget
    const id = w.connect("unmap", () =>
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        const s = cur && slotOf(cur.slot.title.id)
        if (cur && !(s && shown(s))) close()
        return GLib.SOURCE_REMOVE
      }),
    )
    o.gone = () => {
      w.disconnect(id)
      o.gone = undefined
    }
  }

  function empty(o: Open) {
    win.set_focus(null) // on a widget that goes away, it would take the keys with it
    aim = drag = null
    stale = false
    typed = ""
    stop("aim"), stop("type"), stop("read")
    o.gone?.()
    guard("watch's stop", () => o.unwatch?.(), undefined)
    if (o.sub) closeSub(o)
    if (o.view) dropView(o.view)
    if (o.panel) o.panel.visible = false
    guard("onClose", () => o.opens.onClose?.(), undefined)
  }

  function show(slot: Slot) {
    const opens = slot.title.opens
    if (!opens || cur?.slot.title.id === slot.title.id) return
    if (cur) {
      const was = cur
      cur = null
      empty(was)
    } else if (active !== me) active?.close()
    fill(slot, opens)
    if (!settledOn(slot)) return
    active = me
    parting = false
    setOpenId(slot.title.id)
    if (!win.visible) win.present()
    for (const p of peers) if (p !== me) p.cover(true)
  }

  // a menu's own onOpen may have closed it again, or opened another
  function settledOn(slot: Slot): boolean {
    if (cur) return cur.slot === slot
    if (active === me) active = null
    setOpenId(null)
    hide()
    return false
  }

  function hide() {
    if (parting || !win.visible) return
    win.visible = false
    win.keymode = Astal.Keymode.NONE
  }

  function close() {
    if (!cur) return
    const was = cur
    cur = null
    held = 0
    active = null
    empty(was)
    setOpenId(null)
    hide()
    for (const p of peers) if (p !== me) p.cover(false)
  }

  // only ever with no button down: Hyprland ends a held button when a layer takes the keyboard
  const takeKeys = () => {
    if (cur && !held) win.keymode = Astal.Keymode.EXCLUSIVE
  }

  // ── submenus
  function closeSub(o = cur!) {
    const sub = o.sub
    if (!sub) return
    o.sub = undefined
    aim = null
    dropView(sub.view)
    guard("onSub", () => sub.item.onSub?.(false), undefined)
  }

  function openSub(focus = false) {
    const item = cur?.view?.items[cur.view.sel]
    if (!cur || !item?.sub || item.off) return
    if (!cur.sub) {
      const view = new MenuView()
      guard("onSub", () => item.onSub?.(true), undefined)
      view.set(read(item.sub))
      cur.sub = { view, item }
      putView(view, (n) => subBox(n))
    }
    if (focus) step(1, 1)
  }

  function select(depth: number, k: number) {
    const v = views()[depth]
    if (!v || v.sel === k) return
    if (depth === 0) closeSub()
    v.select(k)
  }

  // ── rows read again
  const changed = () => {
    if (timers.read) return
    // several changes in one turn are one read, and it is on the next frame
    timers.read = GLib.idle_add(GLib.PRIORITY_HIGH_IDLE, () => {
      timers.read = 0
      refresh()
      return GLib.SOURCE_REMOVE
    })
  }

  function refresh() {
    const o = cur
    if (!o?.view || o.opens.kind !== "menu") return
    if (drag) return void (stale = true)
    const kept = o.view.set(read(o.opens.rows))
    if (!o.sub) return
    const item = o.view.items[o.view.sel]
    if (!kept || !item?.sub) return closeSub()
    o.sub.item = item
    o.sub.view.set(read(item.sub))
    layer.queue_allocate() // its row may have moved
  }

  function pick(item: Item) {
    const { act, toggle } = item
    if (toggle) return guard(`the switch "${item.text}"`, () => toggle.set(!toggle.on.peek()), undefined)
    close()
    if (!act) return
    GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
      // once Hyprland has answered, it has taken the layer away and given the keyboard back
      win.get_display().sync()
      guard(`"${item.text}"`, act, undefined)
      return GLib.SOURCE_REMOVE
    })
  }

  // ── the pointer
  function track(x: number, y: number) {
    if (!cur) return
    if (drag) return slide(x)
    stop("aim")
    const v = cur.view
    const at = hit(x, y)
    const m = moveDoes(at, x, y, { sel: v?.sel ?? -1, sub: cur.sub?.view.widget.visible ? subBox() : null, aim, picks: views().map((v) => v.picks) })
    if (m.do === "title") {
      const s = slotOf(m.id)
      if (s) show(s)
    } else if (m.do === "wait") {
      aim = { x, y }
      after("aim", MENUBAR.aimMs, () => {
        aim = null
        track(x, y)
      })
    } else if (m.do === "subrow") {
      aim = null
      select(1, m.row)
    } else if (m.do === "row") {
      select(0, m.row)
      if (cur.sub) select(1, -1)
      if (m.opens) {
        openSub()
        aim = { x, y }
      }
    }
  }

  function slide(x: number) {
    if (!drag?.slider) return
    const v = clamp01((x - drag.x) / drag.w), { slider } = drag
    slider.show(v)
    guard("a slider", () => slider.set(v), undefined)
  }

  function endDrag() {
    drag?.slider?.drag(false)
    drag = null
    if (stale) changed()
    stale = false
  }

  function press(x: number, y: number, button: number, onHost: boolean) {
    last = { x, y }
    const at = hit(x, y)
    const slot = at.at === "title" ? slotOf(at.id) : undefined
    if (button === Gdk.BUTTON_MIDDLE && slot?.title.onMiddle) return // the strip's
    held = button
    const what = pressDoes(at, cur?.slot.title.id ?? null, !!slot?.title.opens)
    if (onHost && (what !== "none" || !cur)) parting = true // unless something opens
    if (what === "open") show(slot!)
    else if (what === "close") close()
    else if (what === "press") {
      close()
      const { press } = slot!.title
      if (press) guard(`a press on "${slot!.title.id}"`, press, undefined)
    } else if (!cur) active?.close() // another monitor's menu
    else if (at.at === "menu") {
      const v = views()[at.depth], c = v?.control(x, y, layer)
      if (!c) return
      if (c.control.press) guard("a switch", c.control.press, undefined)
      if (c.control.slider) {
        drag = { x: c.bounds.x, w: c.bounds.w, slider: c.control.slider }
        c.control.slider.drag(true)
        slide(x)
      }
    }
  }

  function release(x: number, y: number) {
    last = { x, y }
    held = 0
    if (parting) {
      parting = false
      if (!cur && !(active && active !== me)) hide()
    }
    if (!cur) return
    if (drag) return endDrag()
    const at = hit(x, y)
    const what = releaseDoes(at, views().map((v) => v.picks))
    if (what === "close") close()
    else {
      if (what === "pick" && at.at === "row") pick(views()[at.depth].items[at.row])
      takeKeys() // a switch leaves it open
    }
  }

  function wheel(e: Gdk.ScrollEvent): boolean {
    const at = cur?.view ? hit(last.x, last.y) : null
    if (at?.at !== "row" && at?.at !== "menu") return false
    const v = views()[at.depth]
    let [, dy] = e.get_deltas()
    if (e.get_direction() === Gdk.ScrollDirection.UP) dy = -1
    if (e.get_direction() === Gdk.ScrollDirection.DOWN) dy = 1
    const px = e.get_unit() === Gdk.ScrollUnit.SURFACE ? dy : dy * WHEEL_ROWS * MENUBAR.row
    if (v.scrollTo(v.scrolled + px, boxOf(at.depth))) track(last.x, last.y) // other rows are under it now
    return true
  }

  function follow(window: Gtk.Window, onHost: boolean) {
    const c = new Gtk.EventControllerLegacy({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
    c.connect("event", (_c, e: Gdk.Event) => {
      const type = e.get_event_type()
      if (type === Gdk.EventType.SCROLL) return onHost && wheel(e as Gdk.ScrollEvent)
      const [ok, x, y] = e.get_position()
      if (!ok) return false
      if (type === Gdk.EventType.MOTION_NOTIFY) {
        // GTK repeats the last position after a key press: that is not the user moving
        if (x === last.x && y === last.y) return false
        last = { x, y }
        // a release that never came (its surface went away)
        if ((held || parting) && !(e.get_modifier_state() & BUTTONS)) {
          held = 0
          if (drag) endDrag()
          if (parting) release(x, y)
          takeKeys()
        }
        track(x, y)
      } else if (type === Gdk.EventType.BUTTON_PRESS) {
        if (!held) press(x, y, (e as Gdk.ButtonEvent).get_button(), onHost)
      } else if (type === Gdk.EventType.BUTTON_RELEASE) {
        if (held === (e as Gdk.ButtonEvent).get_button() || parting) release(x, y)
      }
      return false
    })
    window.add_controller(c)
  }

  // ── the keys
  function step(depth: number, dir: 1 | -1, from?: number) {
    const v = views()[depth]
    if (!v) return
    const k = nextRow(v.picks, from ?? v.sel, dir)
    if (k >= 0) choose(depth, k)
  }
  function choose(depth: number, k: number) {
    select(depth, k)
    const v = views()[depth], box = boxOf(depth), s = v.span(k, box)
    v.scrollTo(scrollTo(s.row, s.scroll, s.view, s.content), box)
  }
  const go = (dir: 1 | -1) => {
    const id = nextTitle(slots.map((s) => ({ id: s.title.id, can: !!s.title.opens && shown(s) })), cur!.slot.title.id, dir)
    const s = slotOf(id)
    if (s) show(s)
  }

  function key(k: number, mods: Gdk.ModifierType): boolean {
    if (!cur) return false
    if (cur.opens.kind === "panel") {
      const { onKey } = cur.opens
      if (onKey && guard("onKey", () => onKey(k, mods), false)) return true
      if (k !== Gdk.KEY_Escape) return false
      close()
      return true
    }
    const top = cur.view!, d = cur.sub && cur.sub.view.sel >= 0 ? 1 : 0, v = views()[d]
    switch (k) {
      case Gdk.KEY_Escape: close(); break
      case Gdk.KEY_Down: case Gdk.KEY_KP_Down: step(d, 1); break
      case Gdk.KEY_Up: case Gdk.KEY_KP_Up: step(d, -1); break
      case Gdk.KEY_Home: case Gdk.KEY_KP_Home: step(d, 1, -1); break
      case Gdk.KEY_End: case Gdk.KEY_KP_End: step(d, -1, v.picks.length); break
      case Gdk.KEY_Right: case Gdk.KEY_KP_Right: d === 0 && top.picks[top.sel]?.sub ? openSub(true) : go(1); break
      case Gdk.KEY_Left: case Gdk.KEY_KP_Left: d === 1 ? select(1, -1) : go(-1); break
      case Gdk.KEY_Return: case Gdk.KEY_KP_Enter: {
        const item = v.items[v.sel]
        if (item) item.sub ? openSub(true) : pick(item)
        break
      }
      default: {
        const c = Gdk.keyval_to_unicode(k)
        if (c < 32 || mods & (Gdk.ModifierType.CONTROL_MASK | Gdk.ModifierType.SUPER_MASK | Gdk.ModifierType.ALT_MASK)) break
        typed += String.fromCodePoint(c).toLowerCase()
        after("type", MENUBAR.typeMs, () => (typed = ""))
        const at = typedRow(v.picks, typed)
        if (at >= 0) choose(d, at)
      }
    }
    return true
  }

  const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  keys.connect("key-pressed", (_c, k: number, _code: number, mods: Gdk.ModifierType) => key(k, mods))
  win.add_controller(keys)
  follow(win, true)
  focusMode.subscribe(() => focusMode.peek() && close())

  // the first open doesn't pay for the renderer and the icon font. Before the panels, which take longer
  GLib.timeout_add(GLib.PRIORITY_LOW, WARM_MS / 3, () => {
    const v = new MenuView()
    v.set([{ kind: "item", text: "Ready", on: true, key: "C S A W R" }])
    layer.append(v.widget)
    win.realize()
    naturalSize(v.widget)
    layer.remove(v.widget)
    v.destroy()
    return GLib.SOURCE_REMOVE
  })

  // ── the strip's side
  // panels that ask for it are built once the shell has settled, one at a time
  let warming = false
  function warm() {
    const s = slots.find(({ title: { opens } }) => opens?.kind === "panel" && opens.warm && !panels.has(opens))
    if (!s) return void (warming = false)
    warming = true
    GLib.timeout_add(GLib.PRIORITY_LOW, WARM_MS, () => {
      const p = s.title.opens as Panel
      const w = guard("building a panel", () => panelOf(p, s), null)
      if (w) {
        naturalSize(w) // its styles and text too, not only the widgets
        warm()
      } else warming = false
      return GLib.SOURCE_REMOVE
    })
  }

  function setTitles(next: Slot[]) {
    slots = next
    if (!warming) warm()
    if (!cur) return
    const s = slotOf(cur.slot.title.id), opens = s?.title.opens
    if (!s || !opens) return close()
    if (opens === cur.opens || (opens.kind === "menu" && cur.opens.kind === "menu")) {
      const was = cur.opens
      cur.slot = s
      cur.opens = opens
      listen(cur)
      if (opens !== was && opens.kind === "menu") {
        guard("watch's stop", () => cur!.unwatch?.(), undefined)
        guard("onClose", () => was.onClose?.(), undefined)
        guard("onOpen", () => opens.onOpen?.(), undefined)
        if (!cur) return
        cur.unwatch = guard("watch", () => opens.watch?.(changed), undefined)
        changed()
      }
      settle()
    } else {
      const was = cur
      cur = null
      empty(was)
      fill(s, opens)
      settledOn(s)
    }
  }

  // the strip lays the new titles out on its next frame; the menu goes along on the one after
  function settle() {
    let frames = 0
    bar?.add_tick_callback(() => {
      if (frames++ === 0) return GLib.SOURCE_CONTINUE
      layer.queue_allocate()
      return GLib.SOURCE_REMOVE
    })
  }

  const me: Peer = {
    close,
    cover(on) {
      if (cur) return
      if (on) win.present()
      else hide()
    },
  }
  peers.push(me)

  function open(id: string, how: "pointer" | "keys" = "pointer") {
    const s = slotOf(id)
    if (!s?.title.opens || !shown(s)) return
    show(s)
    if (how === "keys" && cur?.view) step(0, 1, -1)
    takeKeys()
  }

  const host: MenuHost = {
    attach(b) {
      bar = b
      follow(b, false)
    },
    setTitles,
    open,
    toggle: (id, how) => (cur?.slot.title.id === id ? close() : open(id, how)),
    close,
    openId,
  }
  return host
}
