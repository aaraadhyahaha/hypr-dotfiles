import GLib from "gi://GLib"
import AstalMpris from "gi://AstalMpris"
import { createState } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import Pango from "gi://Pango"
import { bloomPopover, icon, setTone, toneOfIcon } from "../common/bloom"
import { EASE, ENTER, MOTION, Motion } from "../common/motion"
import { pickPlayer } from "../media/model"
import { config } from "./store.ts"
import { TIMING } from "./configModel.ts"
import { appKeyOf, closeWindow, focusWindow, items, windows, type WindowInfo } from "./service.ts"
import { iconFor } from "./textures.ts"
import { decode, rm, RUN, shoot } from "./capture.ts"
import { menuPoint } from "./menuModel.ts"
import { arrange, CLOSED, cover, step, type PreviewEvent, type PreviewState, type Size } from "./previewModel.ts"
import type { Item, Position, Rect, Win } from "./types.ts"

// Hover a running app (or a minimized window): one card per window with its picture, plus the app's media
// controls. previewModel.ts decides when it opens and closes. The popover takes no grab, so the dock under it
// keeps working, and it follows its icon as the magnification moves it; opened from the menu ("sticky") it does, so a click elsewhere or Escape closes it.

type Opts = {
  overlay: Gtk.Overlay
  position: Position
  /** how far from the dock's screen edge its icons can reach */
  extent: () => number
  /** the monitor's size, logical px */
  room: () => Size
  scale: () => number
  /** where an icon is now (overlay px) */
  rectOf: (key: string) => Rect | null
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
type Card = { address: string; root: Gtk.Widget; title: Gtk.Label; picture: (t: Gdk.Texture, fade: boolean) => void }
type Shot = { texture: Gdk.Texture; w: number; h: number; at: number } // w×h in device px, taken `at` (ms)
const FRESH = 1000 // ms: a picture this young is not taken again
const nowMs = () => GLib.get_monotonic_time() / 1000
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
  private taken = new Map<string, Shot>() // the last picture of each window: shown at once, then renewed
  private taking = new Map<string, Promise<Shot | null>>()
  private ahead = 0 // timer: capture for the icon the pointer rests on, before its previews open
  private point: { x: number; y: number } | null = null // where the popover points now
  private glide: { x: number; y: number; t0: number } | null = null // from one icon to the next
  private gliding = 0
  private opening = 0
  private unsub: () => void

  constructor(o: Opts) {
    this.o = o
    this.anchor = new Gtk.Box({ halign: Gtk.Align.START, valign: Gtk.Align.START, canTarget: false, focusable: false })
    this.anchor.set_size_request(1, 1)
    o.overlay.add_overlay(this.anchor)

    this.shells = { hover: this.shell(false), sticky: this.shell(true) }
    this.now = this.shells.hover
    this.unsub = items.subscribe(() => {
      const open = new Set(windows.get().map((w) => w.address))
      for (const a of this.taken.keys()) if (!open.has(a)) this.taken.delete(a)
      this.sync()
    })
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
  hover(item: Item | null, outward: boolean) {
    const key = item && hasPreviews(item) ? item.key : null
    this.send({ type: "hover", key, outward })
    this.stopAhead()
    if (!key || this.state.open || this.state.over !== key) return
    this.ahead = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.previewShoot, () => {
      this.ahead = 0
      const p = this.plan(windowsOf(key))
      p.known.slice(0, MAX_SHOTS).forEach((w, n) => w && this.take(w, p.sizes[n]).catch(console.error))
      return GLib.SOURCE_REMOVE
    })
  }

  /** the open previews' icon is here now */
  follow(rect: Rect) {
    if (!this.state.open) return
    this.at = rect
    this.place()
  }

  private stopAhead() {
    if (this.ahead) GLib.source_remove(this.ahead)
    this.ahead = 0
  }

  /** open for `key` until a click elsewhere */
  show(key: string) {
    if (!windowsOf(key).length) return
    this.dismiss(null)
    this.send({ type: "show", key })
  }

  /** close, and stay closed while the pointer remains on `key` (the icon it is on was just pressed) */
  dismiss(key = this.state.muted) {
    this.stopAhead()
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
    const was = this.now.pop.get_visible() ? this.point : null
    this.at = this.o.rectOf(key) ?? this.at
    this.o.onOpen(key, sticky) // holds the dock on screen
    this.now = sticky ? this.shells.sticky : this.shells.hover
    this.build(key, wins)
    if (was && this.now.pop.get_visible()) return this.glideFrom(was) // straight from one app to the next
    this.place()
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
    this.glide = null
    this.point = null
    this.cards = []
    const { pop } = this.now
    pop.popdown()
    // a popover that closes under the pointer (a card was clicked) gets no "leave", so the next time it opens
    // GTK reports no "enter" either and it would close again: every opening has a popover of its own
    const kind = this.now === this.shells.sticky ? "sticky" : "hover"
    this.now = this.shells[kind] = this.shell(kind === "sticky")
    GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (pop.unparent(), GLib.SOURCE_REMOVE)) // not inside its own click
    this.o.onClose()
  }

  private place() {
    const { position, overlay, extent } = this.o
    const p = menuPoint(position, this.at, overlay.get_width(), overlay.get_height(), extent(), GAP)
    const g = this.glide
    const left = g ? 1 - EASE.out(Math.min(1, (nowMs() - g.t0) / MOTION.base)) : 0
    const x = Math.max(0, Math.round(p.x + (g ? g.x * left : 0)))
    const y = Math.max(0, Math.round(p.y + (g ? g.y * left : 0)))
    if (this.point?.x === x && this.point.y === y) return
    this.point = { x, y }
    for (const { pop } of [this.shells.hover, this.shells.sticky]) pop.set_pointing_to(new Gdk.Rectangle({ x, y, width: 1, height: 1 }))
    if (this.now.pop.get_visible()) this.now.pop.present()
  }

  /** the popover is on screen at `was`: glide to the icon it belongs to now */
  private glideFrom(was: { x: number; y: number }) {
    const { position, overlay, extent } = this.o
    const to = menuPoint(position, this.at, overlay.get_width(), overlay.get_height(), extent(), GAP)
    const on = Gtk.Settings.get_default()?.gtkEnableAnimations ?? true
    this.glide = on ? { x: was.x - to.x, y: was.y - to.y, t0: nowMs() } : null
    this.place()
    if (!this.glide || this.gliding) return
    this.gliding = this.anchor.add_tick_callback(() => {
      if (this.glide && nowMs() - this.glide.t0 >= MOTION.base) this.glide = null
      this.place()
      if (this.glide) return GLib.SOURCE_CONTINUE
      this.gliding = 0
      return GLib.SOURCE_REMOVE
    })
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

  /** the windows' cards: how big, in which rows, and the windows the compositor knows */
  private plan(wins: Win[]) {
    const info = new Map(windows.get().map((w) => [w.address, w]))
    const room = this.o.room()
    const shape = wins.map((w) => info.get(w.address) ?? { w: 0, h: 0 })
    const wide = this.o.position === "bottom"
    const extent = this.o.extent()
    const free = { w: room.w - PANEL.w - (wide ? 0 : extent), h: room.h - PANEL.h - (wide ? extent : 0) }
    const known = wins.map((w) => info.get(w.address) ?? null)
    return { known, ...arrange(shape, free, CARD, wide) }
  }

  private build(key: string, wins: Win[]) {
    this.clear()
    const { known, sizes, rows } = this.plan(wins)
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
      const w = known[n]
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

    let shown: Gtk.Picture | null = null
    const picture = (t: Gdk.Texture, fade: boolean) => {
      if (shown) return shown.set_paintable(t) // a newer picture of the same window: no fade
      shown = new Gtk.Picture({ paintable: t, contentFit: Gtk.ContentFit.FILL, canShrink: true, hexpand: true, vexpand: true })
      const m = new Motion()
      m.append(shown)
      face.add_overlay(m)
      if (fade) m.animate({ ...ENTER.swap, done: () => placeholder.set_visible(false) })
      else placeholder.set_visible(false)
    }
    return { address: win.address, root, title, picture }
  }

  /** the last picture at once, then a new one when the previews stay open */
  private async picture(card: Card, w: WindowInfo, size: Size) {
    const box = this.box(size)
    const old = this.taken.get(w.address)
    const usable = !!old && old.w === box.w && old.h === box.h
    if (usable) card.picture(old.texture, false)
    if (usable) {
      // capturing costs the compositor frames: not while the pointer runs along the dock
      await new Promise<void>((go) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.previewRenew, () => (go(), GLib.SOURCE_REMOVE)))
      if (!this.cards.includes(card) || nowMs() - old.at < FRESH) return
    }
    const shot = await this.take(w, size)
    if (shot && this.cards.includes(card)) card.picture(shot.texture, true)
  }

  private box(size: Size): Size {
    const scale = this.o.scale()
    return { w: Math.round(size.w * scale), h: Math.round(size.h * scale) }
  }

  /** capture a window, once however many ask for it at the same time */
  private take(w: WindowInfo, size: Size): Promise<Shot | null> {
    const box = this.box(size)
    const id = `${w.address}|${box.w}x${box.h}`
    let job = this.taking.get(id)
    if (!job) {
      job = this.capture(w, box).finally(() => this.taking.delete(id))
      this.taking.set(id, job)
    }
    return job
  }

  /** the file is gone as soon as it is read */
  private async capture(w: WindowInfo, box: Size): Promise<Shot | null> {
    GLib.mkdir_with_parents(DIR, 0o700)
    const path = `${DIR}/${w.address}-${++shots}.ppm`
    if (!(await shoot(w.stableId, path))) return rm(path), null
    const full = cover(w, box)
    const pixbuf = await decode(path, full.w, full.h)
    if (!pixbuf) return null
    const cut = pixbuf.new_subpixbuf(0, 0, Math.min(box.w, pixbuf.get_width()), Math.min(box.h, pixbuf.get_height()))
    const shot = { texture: Gdk.Texture.new_for_pixbuf(cut), w: box.w, h: box.h, at: nowMs() }
    if (windows.get().some((x) => x.address === w.address)) this.taken.set(w.address, shot)
    return shot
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
