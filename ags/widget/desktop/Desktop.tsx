import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { createComputed, createRoot } from "ags"
import GObject from "gi://GObject"
import GLib from "gi://GLib"
import AstalHyprland from "gi://AstalHyprland"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import { execAsync } from "ags/process"
import { Motion, LIFT, MOTION, EASE } from "../common/motion"
import { bloomRow, bloomThumb } from "../common/bloom"
import { createDeskMenu, createEditor, menuUp, onMenuUp } from "./menu"
import { MENU_PAD, MENU_WIDTH } from "../common/glassMenu"
import { parseAwwwQuery } from "../bar/glass/glassModel"
import { toggleWallpapers } from "../wallpapers/Wallpapers"
import { cellToPx, gridFor, pxToCell, sizePx, type Cell, type Size } from "./layout"
import { SIZE_NAMES } from "./catalog"
import { createFrame, previewCard, type Frame, type Ghost, type Host } from "./Frame"
import { Gallery, PREVIEW_SCALE, type Cover } from "./Gallery"
import { editing, setEditing } from "./state"
import * as store from "./store"
import { focusMode } from "../../service/focusMode"
import { barReady } from "../bar/barReady"

// The desktop: one full-screen layer under the windows (layer BOTTOM, inside the bar's exclusive
// zone) holding every widget on a snapping grid. Edit mode lifts it above the windows (TOP),
// dims them behind a scrim, shows remove badges, and opens the gallery.

export const toggleEditWidgets = () => setEditing(!editing.get())

// Holds the Gtk.Fixed and tells the store the real grid whenever the surface is given a new size.
// It asks for no size of its own: a Fixed asks for room for all its children, so cards placed for a
// wider grid (another scale) would stretch the surface, and the grid would be measured from that.
const DesktopArea = GObject.registerClass(
  { GTypeName: "AgsDesktopArea" },
  class DesktopArea extends Gtk.Widget {
    declare _child: Gtk.Widget
    declare _onSize: (w: number, h: number) => void
    declare _w: number
    declare _h: number
    declare cover?: () => Cover | null

    constructor(child: Gtk.Widget, onSize: (w: number, h: number) => void) {
      super({ overflow: Gtk.Overflow.HIDDEN })
      this._child = child
      this._onSize = onSize
      child.set_parent(this)
    }

    vfunc_measure(_o: Gtk.Orientation, _for: number): [number, number, number, number] {
      return [0, 0, -1, -1]
    }

    vfunc_size_allocate(w: number, h: number, _b: number) {
      const [minW] = this._child.measure(Gtk.Orientation.HORIZONTAL, -1)
      const [minH] = this._child.measure(Gtk.Orientation.VERTICAL, -1)
      this._child.allocate(Math.max(w, minW), Math.max(h, minH), -1, null)
      if (w === this._w && h === this._h) return
      this._w = w
      this._h = h
      // never change children from inside an allocation
      GLib.idle_add(GLib.PRIORITY_DEFAULT, () => {
        if (w === this._w && h === this._h) this._onSize(w, h)
        return GLib.SOURCE_REMOVE
      })
    }

    // the children, minus what the gallery's sheet covers
    vfunc_snapshot(s: Gtk.Snapshot) {
      const c = this.cover?.()
      if (!c) return this.snapshot_child(this._child, s)
      const rect = new Graphene.Rect().init(c.x, c.y, c.w, c.h)
      s.push_mask(Gsk.MaskMode.INVERTED_ALPHA)
      s.push_rounded_clip(new Gsk.RoundedRect().init_from_rect(rect, c.radius))
      s.append_color(new Gdk.RGBA({ alpha: c.alpha }), rect)
      s.pop()
      s.pop()
      this.snapshot_child(this._child, s)
      s.pop()
    }

    vfunc_dispose() {
      this._child?.unparent()
      super.vfunc_dispose()
    }
  },
)

function createGhost(fixed: Gtk.Fixed): Ghost {
  const motion = new Motion()
  const box = new Gtk.Box({ hexpand: false, vexpand: false })
  box.add_css_class("dw-ghost")
  const label = new Gtk.Label({ hexpand: true, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
  label.add_css_class("dw-ghost-size")
  box.append(label)
  motion.append(box)
  motion.visible = false
  motion.set_can_target(false)
  fixed.put(motion, 0, 0)
  let at: Cell | null = null
  let size: Size | null = null
  return {
    show(cell, s, { resizing = false, blocked = false } = {}) {
      label.visible = resizing // a dragged card lies over the slot, and the name would show through it
      if (blocked) box.add_css_class("blocked")
      else box.remove_css_class("blocked")
      if (at && size === s && at.col === cell.col && at.row === cell.row && motion.visible) return
      const to = cellToPx(store.getGrid(), cell.col, cell.row)
      const { w, h } = sizePx(s, store.getGrid())
      box.set_size_request(w, h)
      label.label = SIZE_NAMES[s]
      fixed.move(motion, to.x, to.y)
      if (motion.visible && at && size === s) {
        // glide between cells instead of jumping
        const from = cellToPx(store.getGrid(), at.col, at.row)
        motion.animate({ from: { x: from.x - to.x, y: from.y - to.y }, duration: MOTION.fast * 1.6, ease: EASE.out })
      } else {
        motion.set({})
      }
      at = cell
      size = s
      motion.visible = true
    },
    hide() {
      motion.visible = false
      at = null
      size = null
    },
  }
}

const WALL_H = 118
const WALL_GAP = 6 // under the picture: the card's own padding ($menu-pad), so it has the same rim all round

// the empty desktop's menu: the wallpaper's own picture is its button (a plain row when there is no
// image), then the way into edit mode
function desktopRows(fixed: Gtk.Fixed, choose: (act: () => void) => void) {
  const run = (fn: () => void) => () => choose(fn)
  // holds the thumbnail's height while `awww` answers, so the rows below don't jump
  const wall = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, heightRequest: WALL_H + WALL_GAP })
  let shown: string | null | undefined
  const show = (path: string | null) => {
    if (path === shown) return
    shown = path
    const old = wall.get_first_child()
    if (old) wall.remove(old)
    const change = run(() => toggleWallpapers())
    wall.heightRequest = path ? WALL_H + WALL_GAP : -1
    if (!path) {
      const row = bloomRow({ text: "Change Wallpaper", icon: "wallpaper", onClick: change })
      row.add_css_class("glass-solid") // added after the menu was filled, which marks the others
      return wall.append(row)
    }
    const overlay = new Gtk.Overlay({ child: bloomThumb(path, MENU_WIDTH - 2 * MENU_PAD, WALL_H) })
    const chip = new Gtk.Label({ label: "Change Wallpaper", halign: Gtk.Align.START, valign: Gtk.Align.END, marginStart: 8, marginBottom: 8 })
    chip.add_css_class("bloom-wall-chip")
    overlay.add_overlay(chip)
    const b = new Gtk.Button({ child: overlay, heightRequest: WALL_H, marginBottom: WALL_GAP, overflow: Gtk.Overflow.HIDDEN })
    b.add_css_class("bloom-wall")
    b.add_css_class("glass-solid")
    b.connect("clicked", change)
    wall.append(b)
  }
  const rows = [wall, bloomRow({ text: "Edit Widgets", icon: "widgets", onClick: run(() => setEditing(true)) })]
  return () => {
    // the wallpaper of the monitor the menu is on
    const surface = fixed.get_native()?.get_surface()
    const connector = surface ? Gdk.Display.get_default()?.get_monitor_at_surface(surface)?.get_connector() : null
    execAsync(["awww", "query"])
      .then((out) => {
        const outputs = parseAwwwQuery(out)
        show((outputs.find((o) => o.name === connector) ?? outputs[0])?.image ?? null)
      })
      .catch(() => show(null))
    return rows
  }
}

export default function Desktop() {
  const { TOP, LEFT, RIGHT, BOTTOM } = Astal.WindowAnchor
  const fixed = new Gtk.Fixed()
  fixed.add_css_class("dw-desktop")
  const ghost = createGhost(fixed)
  const menu = createDeskMenu(fixed)
  createEditor(fixed)
  const host: Host = {
    fixed,
    ghost,
    menu,
    // drawing order is child order: move to the end to draw above the rest
    raise: (w) => w.insert_before(fixed, null),
  }

  const frames = new Map<string, { frame: Frame; dispose: () => void }>()
  let first = true
  // no cards until the surface is measured: built on a guessed grid, they would jump to the real one
  let measured = false
  const sync = () => {
    if (!measured) return
    const list = store.items.get()
    const seen = new Set<string>()
    for (const it of list) {
      seen.add(it.id)
      const f = frames.get(it.id)
      if (f) {
        f.frame.update(it)
        continue
      }
      createRoot((dispose) => {
        const frame = createFrame(host, it, { animateIn: !first })
        frames.set(it.id, { frame, dispose })
      })
    }
    for (const [id, f] of frames)
      if (!seen.has(id)) {
        f.frame.destroy()
        f.dispose()
        frames.delete(id)
      }
    first = false
  }
  store.items.subscribe(sync)
  const area = new DesktopArea(fixed, (w: number, h: number) => {
    store.setGrid(gridFor(w, h))
    if (measured) return
    measured = true
    sync()
  })

  // clicks that land on the desktop itself, not on a widget
  const onEmpty = (x: number, y: number) => {
    const w = fixed.pick(x, y, Gtk.PickFlags.DEFAULT)
    return w === fixed || w === null
  }
  const rows = desktopRows(fixed, menu.choose)
  const right = new Gtk.GestureClick({ button: Gdk.BUTTON_SECONDARY })
  right.connect("pressed", (g, _n, x, y) => {
    if (!onEmpty(x, y)) return
    g.set_state(Gtk.EventSequenceState.CLAIMED)
    menu.open(x, y, rows())
  })
  fixed.add_controller(right)
  const left = new Gtk.GestureClick({ button: Gdk.BUTTON_PRIMARY })
  left.connect("released", (_g, _n, x, y) => {
    if (editing.get() && onEmpty(x, y)) setEditing(false)
  })
  fixed.add_controller(left)

  // ── the gallery, and widgets dragged out of it ────────────────────────────
  type Proxy = { m: Motion; dispose: () => void; w: number; h: number; fx: number; fy: number; size: Size; kind: string; config: Record<string, unknown> }
  let proxy: Proxy | null = null
  const drop = (p: Proxy) => {
    fixed.remove(p.m)
    p.dispose()
  }
  const proxyAt = (x: number, y: number) => ({ left: x - proxy!.fx * proxy!.w, top: y - proxy!.fy * proxy!.h })
  const overSheet = (x: number, y: number) => {
    const [ok, r] = gallery.sheet.compute_bounds(fixed)
    return ok && r.contains_point(new Graphene.Point({ x, y }))
  }
  const gallery = Gallery({
    // miniatures animate only while the gallery is open
    live: editing,
    desktop: fixed,
    add: (kind, size, config) => store.add(kind, size, undefined, config) !== null,
    done: () => setEditing(false),
    drag: {
      begin(kind, size, config, x, y, fx, fy) {
        const { w, h } = sizePx(size, store.getGrid())
        const m = new Motion()
        const { card, dispose } = previewCard(kind, size, config, editing, store.getGrid())
        m.append(card)
        m.set_can_target(false)
        proxy = { m, dispose, w, h, fx, fy, size, kind, config }
        const { left, top } = proxyAt(x, y)
        fixed.put(m, left, top)
        // grow from the preview's scale about the grab point (the pivot is the centre: offset it)
        const k = (s: number) => ({ x: (fx * w - w / 2) * (1 - s), y: (fy * h - h / 2) * (1 - s) })
        const a = k(PREVIEW_SCALE)
        const b = k(LIFT)
        m.animate({
          from: { ...a, scale: PREVIEW_SCALE },
          to: { ...b, scale: LIFT },
          duration: MOTION.enter,
          ease: EASE.out,
        })
        m.add_css_class("dw-proxy")
        gallery.dim(true)
      },
      move(x, y) {
        if (!proxy) return
        const { left, top } = proxyAt(x, y)
        fixed.move(proxy.m, left, top)
        const spot = overSheet(x, y) ? null : store.slotFor(null, proxy.size, pxToCell(store.getGrid(), left, top))
        if (spot) ghost.show(spot, proxy.size)
        else ghost.hide()
      },
      end(x, y) {
        if (!proxy) return
        const p = proxy
        proxy = null
        ghost.hide()
        gallery.dim(false)
        const { left, top } = { left: x - p.fx * p.w, top: y - p.fy * p.h }
        const id = overSheet(x, y) ? null : store.add(p.kind, p.size, pxToCell(store.getGrid(), left, top), p.config)
        const f = id ? frames.get(id) : null
        if (f) {
          // hand over to the real widget, which settles from right where the pointer let go
          const it = store.items.get().find((i) => i.id === id)!
          const slot = cellToPx(store.getGrid(), it.col, it.row)
          f.frame.settleFrom(left - slot.x, top - slot.y, LIFT)
          drop(p)
          return
        }
        // dropped back on the gallery (or nowhere to go): shrink away
        p.m.animate({ to: { scale: PREVIEW_SCALE, opacity: 0 }, duration: MOTION.exit, ease: EASE.in, done: () => drop(p) })
      },
    },
  })

  area.cover = () => gallery.cover(area)
  gallery.onMove(() => area.queue_draw())

  const overlay = new Gtk.Overlay({ child: area })
  overlay.add_overlay(gallery.widget)
  editing.subscribe(() => (editing.get() ? gallery.open() : gallery.close()))

  // after the bar, so the first size it gets is already clear of the bar's strip
  const shown = createComputed(() => barReady() && !focusMode())

  return (
    <window
      $={(obj) => {
        const self = obj as Astal.Window
        const key = new Gtk.EventControllerKey()
        key.connect("key-pressed", (_c, keyval) => {
          if (keyval === Gdk.KEY_Escape && editing.get()) {
            setEditing(false)
            return true
          }
          return false
        })
        self.add_controller(key)
        // The desktop asks for the keyboard only while it is typed in or one of its menus is up. A layer that
        // always may have it takes it from the window in use whenever it maps (every shell restart), and
        // Hyprland gives no focus to a window that opens while a layer has it.
        const { NONE, ON_DEMAND, EXCLUSIVE } = Astal.Keymode
        const typing = () => self.get_focus() instanceof Gtk.TextView || self.get_focus() instanceof Gtk.Text
        const keys = () => {
          // Hyprland doesn't hand the keyboard to a mapped layer that turns ON_DEMAND, only to an EXCLUSIVE
          // one: a note asks that way, and lets the pointer go again as soon as it has the keyboard
          const mode = editing.get() ? EXCLUSIVE : typing() && !self.is_active ? EXCLUSIVE : typing() || menuUp() ? ON_DEMAND : NONE
          if (self.keymode !== mode) self.keymode = mode
        }
        const apply = () => {
          const on = editing.get()
          self.layer = on ? Astal.Layer.TOP : Astal.Layer.BOTTOM
          if (on) self.add_css_class("editing")
          else {
            self.remove_css_class("editing")
            // hand the keyboard back: nothing on the desktop keeps focus after editing
            self.set_focus(null)
          }
          keys()
        }
        editing.subscribe(apply)
        self.connect("notify::focus-widget", keys)
        self.connect("notify::is-active", () => {
          // the keyboard went elsewhere: stop typing, rather than ask for it back
          if (!self.is_active && !editing.get() && typing() && !menuUp()) self.set_focus(null)
          keys()
        })
        // The window in use is still the active one to Hyprland, so neither pointing at it nor a click gives it
        // the keyboard back: the desktop lets go when the pointer leaves it. Not for its own "Edit Widget…"
        // form, a surface apart: pointing at that leaves the desktop too, and nothing could be typed in it
        const pointer = new Gtk.EventControllerMotion()
        pointer.connect("leave", () => !editing.get() && typing() && !menuUp() && self.set_focus(null))
        self.add_controller(pointer)
        onMenuUp(keys)
        apply()
        // a window that opens while a note is typed in gets the keyboard (hypr/conf/new_focus.lua)
        AstalHyprland.get_default().connect("client-added", () => !editing.get() && self.set_focus(null))
      }}
      name="desktop"
      namespace="desktop"
      class="Desktop"
      layer={Astal.Layer.BOTTOM}
      anchor={TOP | LEFT | RIGHT | BOTTOM}
      exclusivity={Astal.Exclusivity.NORMAL}
      keymode={Astal.Keymode.NONE}
      application={app}
      // last: the surface maps with every layer-shell property already set
      visible={shown}
    >
      {overlay}
    </window>
  )
}

