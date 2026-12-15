import GLib from "gi://GLib"
import AstalMpris from "gi://AstalMpris"
import { createState } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import Pango from "gi://Pango"
import { bloomPopover, icon, setTone, toneOfIcon } from "../common/bloom"
import { ENTER, Motion } from "../common/motion"
import { pickPlayer } from "../media/model"
import { config } from "./store.ts"
import { appKeyOf, closeWindow, focusWindow, items, windows, type WindowInfo } from "./service.ts"
import { iconFor } from "./textures.ts"
import { decode, rm, RUN, shoot } from "./capture.ts"
import { menuPoint } from "./menuModel.ts"
import { arrange, CLOSED, cover, step, type PreviewEvent, type PreviewState, type Size } from "./previewModel.ts"
import type { Item, Position, Rect, Win } from "./types.ts"

// Hover a running app (or a minimized window): one card per window with its picture, plus the app's media
// controls. previewModel.ts decides when it opens and closes. The popover takes no grab, so the dock under it
// keeps working; opened from the menu ("sticky") it does, so a click elsewhere or Escape closes it.

type Opts = {
  overlay: Gtk.Overlay
  position: Position
  /** how far from the dock's screen edge its icons can reach */
  extent: () => number
  /** the monitor's size, logical px */
  room: () => Size
  scale: () => number
  /** on screen or not, and for which icon */
  onOpen: (key: string, sticky: boolean) => void
  onClose: () => void
}

const SIDE = { bottom: Gtk.PositionType.TOP, left: Gtk.PositionType.RIGHT, right: Gtk.PositionType.LEFT }
const GAP = 8
const DIR = `${RUN}/ags-dock-previews`
const MAX_SHOTS = 8
// what a card adds around its picture, and the panel around the cards (styles/_dockpreviews.scss)
const CARD = { w: 16, h: 64 }
const PANEL = { w: 64, h: 160 }

type Shell = { pop: Gtk.Popover; holder: Gtk.Box }
type Card = { address: string; root: Gtk.Widget; title: Gtk.Label; picture: (t: Gdk.Texture) => void }
let shots = 0 // numbers the files, so two openings never share one

/** the windows an icon stands for */
function windowsOf(key: string): Win[] {
  const item = items.get().find((i) => i.key === key)
  return item?.kind === "app" ? item.app.windows : item?.kind === "minimized" ? [item.win] : []
}

export const hasPreviews = (item: Item | null) =>
  config.get().previews && !!item && (item.kind === "minimized" || (item.kind === "app" && item.app.windows.length > 0))

const where = (w: Win) => (w.minimized ? "Minimized" : w.workspaceId > 0 ? `Workspace ${w.workspaceId}` : "Scratchpad")

function label(text: string, cls: string) {
  // one character wide at least: the card's width comes from its picture, never from the title
  const l = new Gtk.Label({ label: text, xalign: 0, hexpand: true, ellipsize: Pango.EllipsizeMode.END, widthChars: 1, maxWidthChars: 1 })
  l.add_css_class(cls)
  return l
}

export class DockPreviews {
  private o: Opts
  private anchor: Gtk.Box
  // one per mode: a popover whose autohide changes after it was shown no longer gets the pointer
  private shells: { hover: Shell; sticky: Shell }
  private now: Shell
  private state: PreviewState = CLOSED
  private timer = 0
  private at: Rect = { x: 0, y: 0, w: 0, h: 0 } // the icon under the pointer
  private cards: Card[] = []
  private opening = 0
  private unsub: () => void

  constructor(o: Opts) {
    this.o = o
    this.anchor = new Gtk.Box({ halign: Gtk.Align.START, valign: Gtk.Align.START, canTarget: false, focusable: false })
    this.anchor.set_size_request(1, 1)
    o.overlay.add_overlay(this.anchor)

    this.shells = { hover: this.shell(false), sticky: this.shell(true) }
    this.now = this.shells.hover
    this.unsub = items.subscribe(() => this.sync())
  }

  private shell(autohide: boolean): Shell {
    const pop = new Gtk.Popover({ hasArrow: false, position: SIDE[this.o.position], autohide })
    const holder = new Gtk.Box()
    pop.add_css_class("dock-menu-pop")
    bloomPopover(pop, holder, this.o.position)
    pop.set_parent(this.anchor)
    pop.connect("closed", () => this.state.open && this.now.pop === pop && this.send({ type: "dismiss", key: null }))
    const motion = new Gtk.EventControllerMotion()
    motion.connect("enter", () => this.send({ type: "enter" }))
    motion.connect("leave", () => this.send({ type: "leave" }))
    pop.add_controller(motion)
    return { pop, holder }
  }

  /** the pointer moved onto another icon (or off them all) */
  hover(item: Item | null, rect: Rect | null, outward: boolean) {
    const key = item && hasPreviews(item) ? item.key : null
    if (rect && key) this.at = rect
    this.send({ type: "hover", key, outward })
  }

  /** open for `key` until a click elsewhere */
  show(key: string, at: Rect) {
    if (!windowsOf(key).length) return
    this.dismiss(null)
    this.at = at
    this.send({ type: "show", key })
  }

  /** close, and stay closed while the pointer remains on `key` (the icon it is on was just pressed) */
  dismiss(key = this.state.muted) {
    this.send({ type: "dismiss", key })
  }

  dispose() {
    this.unsub()
    this.dismiss(null)
    this.shells.hover.pop.unparent()
    this.shells.sticky.pop.unparent()
    this.o.overlay.remove_overlay(this.anchor)
  }

  private send(e: PreviewEvent) {
    const before = this.state.open
    const r = step(this.state, e)
    if (r.timer !== "keep" && this.timer) {
      GLib.source_remove(this.timer)
      this.timer = 0
    }
    if (typeof r.timer === "number")
      this.timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, r.timer, () => {
        this.timer = 0
        this.send({ type: "fire" })
        return GLib.SOURCE_REMOVE
      })
    this.state = r.state
    if (r.state.open === before) return
    if (r.state.open) this.open(r.state.open)
    else this.close()
  }

  private open(key: string) {
    const ticket = ++this.opening
    const wins = windowsOf(key)
    if (!wins.length) return this.dismiss(null)
    const { sticky } = this.state
    const cold = !this.anchor.get_mapped()
    this.o.onOpen(key, sticky) // holds the dock on screen
    this.now = sticky ? this.shells.sticky : this.shells.hover
    this.build(key, wins)
    this.place()
    if (this.now.pop.get_visible()) {
      // straight from one app to the next: the same popover, moved once the anchor has its new place
      this.anchor.add_tick_callback(() => {
        if (this.now.pop.get_visible()) this.now.pop.present()
        return GLib.SOURCE_REMOVE
      })
      return
    }
    if (!cold) return this.now.pop.popup()
    // a hidden dock's surface needs a moment before it can carry a popup (as in Menu.tsx)
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 150, () => {
      if (ticket !== this.opening || !this.state.open) return GLib.SOURCE_REMOVE
      this.place()
      this.now.pop.popup()
      return GLib.SOURCE_REMOVE
    })
  }

  private close() {
    this.opening++
    this.now.pop.popdown()
    this.clear()
    this.o.onClose()
  }

  private place() {
    const { position, overlay, extent } = this.o
    const p = menuPoint(position, this.at, overlay.get_width(), overlay.get_height(), extent(), GAP)
    this.anchor.marginStart = Math.max(0, Math.round(p.x))
    this.anchor.marginTop = Math.max(0, Math.round(p.y))
  }

  private clear() {
    this.cards = []
    for (let c = this.now.holder.get_first_child(); c; c = this.now.holder.get_first_child()) this.now.holder.remove(c)
  }

  /** the windows changed while open: titles follow, cards of closed windows leave */
  private sync() {
    const key = this.state.open
    if (!key) return
    const wins = new Map(windowsOf(key).map((w) => [w.address, w]))
    const gone = this.cards.filter((c) => !wins.has(c.address))
    this.cards = this.cards.filter((c) => wins.has(c.address))
    for (const c of this.cards) {
      const title = wins.get(c.address)!.title
      if (title) c.title.set_label(title)
    }
    if (!this.cards.length) return this.dismiss(null)
    if (!gone.length) return
    this.send({ type: "shrink" })
    for (const c of gone) {
      const row = c.root.get_parent() as Gtk.Box
      row.remove(c.root)
      if (!row.get_first_child()) row.unparent()
    }
  }

  // ---------- content ----------

  private build(key: string, wins: Win[]) {
    this.clear()
    const info = new Map(windows.get().map((w) => [w.address, w]))
    const room = this.o.room()
    const shape = wins.map((w) => info.get(w.address) ?? { w: 0, h: 0 })
    const wide = this.o.position === "bottom"
    const extent = this.o.extent()
    const free = { w: room.w - PANEL.w - (wide ? 0 : extent), h: room.h - PANEL.h - (wide ? extent : 0) }
    const { sizes, rows } = arrange(shape, free, CARD, wide)

    const appKey = wins[0].appKey
    const gicon = iconFor({ desktopId: appKey.startsWith("class:") ? null : appKey, key: appKey })
    const panel = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2 })
    panel.add_css_class("bloom")
    panel.add_css_class("dock-previews")
    setTone(panel, toneOfIcon(gicon))

    const grid = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2 })
    this.cards = []
    for (const row of rows) {
      const box = new Gtk.Box({ spacing: 2, halign: Gtk.Align.CENTER })
      for (const i of row) {
        const card = this.card(wins[i], sizes[i], new Gtk.Image({ gicon, pixelSize: 48 }))
        this.cards.push(card)
        box.append(card.root)
      }
      grid.append(box)
    }
    panel.append(grid)
    const media = mediaRow(appKey)
    if (media) panel.append(media)
    this.now.holder.append(panel)
    this.cards.slice(0, MAX_SHOTS).forEach((c, n) => {
      const w = info.get(c.address)
      if (w) this.picture(c, w, sizes[n]).catch(console.error)
    })
  }

  private card(win: Win, size: Size, placeholder: Gtk.Image): Card {
    const act = (f: () => void) => () => {
      this.dismiss(null)
      f()
    }
    // sized by its box, so a picture arriving later changes nothing around it
    const face = new Gtk.Overlay({ overflow: Gtk.Overflow.HIDDEN, halign: Gtk.Align.CENTER })
    face.set_child(new Gtk.Box({ widthRequest: size.w, heightRequest: size.h }))
    face.add_css_class("dock-preview-face")
    face.add_overlay(placeholder)

    const title = label(win.title || win.appKey, "dock-preview-title")
    const words = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, hexpand: true, valign: Gtk.Align.CENTER })
    words.append(title)
    words.append(label(where(win), "bloom-sub"))
    const body = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 8 })
    const head = new Gtk.Box({ spacing: 4 })
    head.add_css_class("dock-preview-head")
    head.append(words)
    const room = new Gtk.Box({ widthRequest: 28 }) // the close button lies over the card: a button can't hold another
    head.append(room)
    body.append(head)
    body.append(face)

    const main = new Gtk.Button({ child: body })
    main.add_css_class("dock-preview")
    main.connect("clicked", act(() => focusWindow(win.address)))
    const middle = new Gtk.GestureClick({ button: Gdk.BUTTON_MIDDLE })
    middle.connect("released", () => closeWindow(win.address))
    main.add_controller(middle)

    const x = new Gtk.Button({ child: icon("close"), halign: Gtk.Align.END, valign: Gtk.Align.START, tooltipText: "Close window" })
    x.add_css_class("dock-preview-close")
    x.connect("clicked", () => closeWindow(win.address))
    const root = new Gtk.Overlay({ child: main })
    root.add_overlay(x)

    const picture = (t: Gdk.Texture) => {
      const m = new Motion()
      m.append(new Gtk.Picture({ paintable: t, contentFit: Gtk.ContentFit.FILL, canShrink: true, hexpand: true, vexpand: true }))
      face.add_overlay(m)
      m.animate({ ...ENTER.swap, done: () => placeholder.set_visible(false) })
    }
    return { address: win.address, root, title, picture }
  }

  /** capture a window for its card; the file is gone as soon as it is read */
  private async picture(card: Card, w: WindowInfo, size: Size) {
    GLib.mkdir_with_parents(DIR, 0o700)
    const path = `${DIR}/${w.address}-${++shots}.ppm`
    if (!(await shoot(w.stableId, path))) return rm(path)
    const scale = this.o.scale()
    const box = { w: Math.round(size.w * scale), h: Math.round(size.h * scale) }
    const full = cover(w, box)
    const pixbuf = await decode(path, full.w, full.h)
    if (!pixbuf || !this.cards.includes(card)) return
    const cut = pixbuf.new_subpixbuf(0, 0, Math.min(box.w, pixbuf.get_width()), Math.min(box.h, pixbuf.get_height()))
    card.picture(Gdk.Texture.new_for_pixbuf(cut))
  }
}

// ---------- media ----------

const mpris = AstalMpris.get_default()

/** what the app is playing, with previous, play/pause and next; null without a player */
function mediaRow(appKey: string): Gtk.Widget | null {
  const player = pickPlayer(mpris.get_players().filter((p) => appKeyOf([p.entry, p.identity]) === appKey))
  if (!player) return null
  const row = new Gtk.Box({ spacing: 6 })
  row.add_css_class("dock-preview-media")
  const title = label("", "dock-preview-title")
  const artist = label("", "bloom-sub")
  const words = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, hexpand: true, valign: Gtk.Align.CENTER })
  words.append(title)
  words.append(artist)
  row.append(words)
  const button = (name: Parameters<typeof icon>[0], tip: string, f: () => void) => {
    const b = new Gtk.Button({ child: icon(name, true), valign: Gtk.Align.CENTER, tooltipText: tip })
    b.add_css_class("bloom-round")
    b.connect("clicked", f)
    row.append(b)
    return b
  }
  const [glyph, setGlyph] = createState("play_arrow")
  const back = button("skip_previous", "Previous", () => player.previous())
  button(glyph, "Play or pause", () => player.play_pause())
  const next = button("skip_next", "Next", () => player.next())
  const show = () => {
    title.set_label(player.title || player.identity)
    artist.set_label(player.artist || "")
    artist.set_visible(!!player.artist)
    setGlyph(player.playbackStatus === AstalMpris.PlaybackStatus.PLAYING ? "pause" : "play_arrow")
    back.set_sensitive(player.canGoPrevious)
    next.set_sensitive(player.canGoNext)
  }
  show()
  const ids = [player.connect("notify", show), mpris.connect("player-closed", (_m, p) => p === player && row.set_visible(false))]
  row.connect("unmap", () => {
    if (ids.length) player.disconnect(ids[0]), mpris.disconnect(ids[1])
    ids.length = 0
  })
  return row
}
