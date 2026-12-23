import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GObject from "gi://GObject"
import cairo from "cairo"
import { Gdk, Gtk } from "ags/gtk4"
import AstalHyprland from "gi://AstalHyprland"
import { config, update } from "./store.ts"
import { acceptsFiles, activeAddress, focusWindow, isInstalled, launch, onLaunch, restore, run } from "./service.ts"
import { cycle, decide } from "./clickModel.ts"
import type { Click } from "./clickModel.ts"
import { guardLaunch } from "./launchModel.ts"
import { inside, pressKind } from "./pressModel.ts"
import { FRESH_SCROLL, scrollBurst } from "./scrollModel.ts"
import { TIMING } from "./configModel.ts"
import { bounce, bounceDone, bounceHeight, bounceStop, done, retarget, still, valueAt } from "./rampModel.ts"
import type { Bounce, Ramp } from "./rampModel.ts"
import { withLeaving } from "./itemsModel.ts"
import { cornerSize, thumbRects } from "./minimizeModel.ts"
import { DockDrag } from "./drag.ts"
import { DRAG_SLOP, isRemovable, pinnedAfterDrop, placeAt } from "./reorderModel.ts"
import { addStacks, APP_MIME, fromEntries, fromText, installedOnly, planDrop, takeAppDrop } from "./dropModel.ts"
import type { Over, Payload, Plan } from "./dropModel.ts"
import { DropFx } from "./dropFx.ts"
import { dropText, labelAnchor, swollen, SWELL, type Target } from "./dropFxModel.ts"
import { animationsOn, EASE, MOTION } from "../common/motion"
import { fitIconSize, hitTest, layout, metricsFor, pixelRect, SPREAD, snap, thickness, toAxes, toRect } from "./layoutModel.ts"
import type { Layout, Slot } from "./layoutModel.ts"
import type { DockFrame, DrawIcon } from "./frame.ts"
import type { Item, Position, Rect } from "./types.ts"
import type { DockStrip } from "./DockStrip.ts"
import { hasLid, iconFor, iconTexture, iconTextureCached, iconTextureNow, themed, thumbAt, thumbOf, warmIcon } from "./textures.ts"
import { trashFiles } from "./trash.ts"
import { badges, watchBadges } from "./badges.ts"
import type { Badge } from "./badgeModel.ts"
import { audio, streamsOf, toggleMute, watchAudio } from "./audio.ts"
import { hitRect } from "./audioModel.ts"
import type { Sound } from "./audioModel.ts"
import { badgeMetrics } from "./badgeModel.ts"
import { openTrash } from "../files/fileList.ts"
import { fileIcon } from "../launcher/preview"
import { readDropText } from "./dragRead.ts"

// Input, state and frame building for one dock surface. Events record what is wanted and call
// schedule(); one tick callback on the strip advances the ramps, builds the frame and removes itself
// as soon as nothing is moving.

const HOLD_SLOP = 8
const PRESSED_OPACITY = 0.7
const RESIZE_CURSOR = { bottom: "ns-resize", left: "ew-resize", right: "ew-resize" } as const

function iconOf(item: Item) {
  if (item.kind === "app") return iconFor(item.app)
  if (item.kind === "minimized") return iconFor({ desktopId: item.win.appKey.startsWith("class:") ? null : item.win.appKey, key: item.win.appKey })
  if (item.kind === "stack") return themed("folder-download")
  if (item.kind === "trash") return themed(item.full ? "user-trash-full" : "user-trash")
  return null
}

function nameOf(item: Item): string | null {
  if (item.kind === "app") return item.app.name
  if (item.kind === "minimized") return item.win.title || item.win.appKey
  if (item.kind === "stack") return item.path.replace(/\/+$/, "").split("/").pop() || item.path
  if (item.kind === "trash") return "Trash"
  return null
}

/** an icon of the apps section: the ones that can be dragged to reorder */
const draggable = (item: Item) => item.kind === "app" && !item.recent

type Entry = { item: Item; rect: Rect }
// what is being dragged over the dock from outside: read once the system has the data, planned on every move
type DropIn = { at: { x: number; y: number }; read: boolean; reading: boolean; payload: Payload | null; plan: Plan; icon: Gio.Icon | null }
// `fresh`: the textures are the right size; until they are, the previous ones (scaled) stand in
type Asset = { icon: Gio.Icon | null; sig: string; rest: Gdk.Texture | null; hi: Gdk.Texture | null; thumb: Gdk.Texture | null; thumbRest: Gdk.Texture | null; fresh: boolean }
// what depends only on the item list, config and surface, not on the pointer
type Fixed = { sig: string; slots: Slot[]; size: number; length: number; mag: number; rest: Layout }

// an app's badge and progress; the last text and value stay while they fade out
type Mark = { text: string; value: number; badge: Ramp; bar: Ramp }

const SAMPLES = 600
/** a duration in ms, or 0 when GTK animations are off */
const ms = (d: number) => (animationsOn() ? d : 0)
const nowMs = () => GLib.get_monotonic_time() / 1000
/** presence heads out on `in`, comes back on `out` */
const easeOf = (r: Ramp) => (r.to === 0 ? EASE.in : EASE.out)
const HOP_PERIOD = MOTION.slide * 2
const HOP_HEIGHT = 0.45 // of the icon size

// an icon that is only passing through: no dots, badge or picture
const PLAIN = { exact: null, hi: null, thumb: null, thumbRest: null, presence: 1, dots: { n: 0, here: false, urgent: false }, badge: null, badgeAlpha: 0, progress: null, progressAlpha: 0, audio: null, audioAlpha: 0, lid: null }

class Ring {
  private v: number[] = []
  total = 0 // samples pushed since start
  push(x: number) {
    this.v[this.total++ % SAMPLES] = x
  }
  /** samples in the window above `limit` */
  above(limit: number) {
    return this.v.filter((x) => x > limit).length
  }
  pct(p: number) {
    if (!this.v.length) return 0
    const a = [...this.v].sort((x, y) => x - y)
    return a[Math.min(a.length - 1, Math.floor(p * a.length))]
  }
}

export class DockController {
  private strip: DockStrip
  private monitor: Gdk.Monitor
  private position: Position
  private list: Item[] = []
  private shown: Item[] = [] // `list` plus the items still animating out
  private last = new Map<string, Item>() // last content of every shown key
  private presence = new Map<string, Ramp>()
  private shownSig = ""
  private primed = false // the first setItems has no animation
  private hops = new Map<string, Bounce>()
  private launching = new Map<string, { n: number; timer: number }>()
  private urgentNow = new Set<string>()
  private marks = new Map<string, Mark>()
  private sounds = new Map<string, { state: Sound; fade: Ramp }>() // the last state stays while it fades out
  private muting: string | null = null // the button went down on this app's speaker disc
  private asking = new Set<string>() // apps whose LauncherEntry says urgent
  private pointer: { x: number; y: number } | null = null
  private pressed: { key: string; x: number; y: number } | null = null
  private held = false
  private holdTimer = 0
  private entries: Entry[] = []
  private cells: (Item | null)[] = [] // what each slot of `lay` holds: null is a drag placeholder
  private lay: Layout | null = null
  private current: DockFrame | null = null
  private region = ""
  private tickId = 0
  private hovering = false
  private strength: Ramp = still(0)
  private lastMain: number | null = null
  private fixed: Fixed | null = null
  private surface = { w: 0, h: 0 } // the strip's last allocation: a side dock's length is the allocated height, not the monitor's
  private assets = new Map<string, Asset>()
  private ticks = 0
  private tickUs = new Ring()
  private intervalMs = new Ring()
  private lastTick = -1
  private lastMoveAt = -Infinity // frame-clock ms of the last pointer position change
  private moved = false
  private period = 0 // the output's frame period in ms, from the frame clock's refresh info
  private hypr = AstalHyprland.get_default()
  private ws = 0
  private cleanup: (() => void)[] = []
  /** the dock opens its menu here: `key` null is the placeholder (separator, empty dock) */
  onMenu: ((key: string | null, rect: Rect, alt: boolean) => void) | null = null
  /** a folder stack was clicked */
  onStack: ((path: string, rect: Rect) => void) | null = null
  /** the icon under the pointer changed; `outward`: the pointer is heading away from the dock */
  onHover: ((item: Item | null, outward: boolean) => void) | null = null
  /** an icon was pressed, or the dock went away: no previews until the pointer is on another one */
  onHoverEnd: ((key: string | null) => void) | null = null
  /** where the icon whose previews are open is now: magnification moves it under the pointer */
  onFollow: ((rect: Rect) => void) | null = null
  private previewing: string | null = null // this icon's previews are open: they stand in for its name
  private veiled: string | null = null // the minimize effect is drawing this icon: its slot stays empty
  private catchUp: Ramp = still(0) // px the magnification still trails a pointer that came back from the previews
  private hovered: string | null = null // last reported to onHover
  private outward = false
  private menuOpen = false // a menu is open: the magnification stays where it was
  // keyboard mode's selection (keyboard.ts). `shown`: it drives the magnification like a pointer at the
  // item's centre; false while the real pointer has taken over, and then the hovered item is selected.
  private kbd: { key: string; at: Ramp | null; shown: boolean } | null = null
  private seen: { x: number; y: number } | null = null // where real motion was last reported
  /** a mouse button went down on the dock */
  onPress: (() => void) | null = null
  /** the real pointer took the selection over, and has now left the dock */
  onPointerAway: (() => void) | null = null
  /** the item list changed */
  onItems: (() => void) | null = null
  private scroll = FRESH_SCROLL // touchpad remainder, see scrollModel.ts
  private cycling: { key: string; address: string; timer: number } | null = null
  private drag = new DockDrag(ms)
  private cursor = ""
  private press: { x: number; y: number; hit: { item: Item; rect: Rect } | null } | null = null // the drag gesture's press
  /** a drag began (`on`) or ended: the dock stays up, and Escape needs the keyboard */
  onDrag: ((on: boolean, kind: "reorder" | "resize") => void) | null = null
  /** something dragged from outside entered (`on`) or left the dock: it stays up */
  onDrop: ((on: boolean) => void) | null = null
  private dropIn: DropIn | null = null
  private dropHeld = false // last told to onDrop
  private fx = new DropFx<Gio.Icon>(ms) // how the icon under a dragged file answers
  private spring: { key: string; timer: number } | null = null // a drag resting on an app icon
  private opens = new Map<string, boolean>() // app key → can it be launched with files

  constructor(strip: DockStrip, monitor: Gdk.Monitor) {
    this.strip = strip
    this.monitor = monitor
    this.position = config.get().position

    strip.set_can_target(true)
    const motion = new Gtk.EventControllerMotion()
    motion.connect("motion", (_c, x: number, y: number) => {
      if (this.pressed && !this.held && Math.hypot(x - this.pressed.x, y - this.pressed.y) > HOLD_SLOP) this.stopHold()
      this.realMotion(x, y)
      this.setPointer({ x, y })
    })
    // entering alone takes nothing over: the dock also appears under a pointer that rests there
    motion.connect("enter", (_c, x: number, y: number) => {
      this.seen = { x, y }
      this.setPointer({ x, y })
    })
    motion.connect("leave", () => {
      this.stopHold()
      this.seen = null
      this.setPointer(null)
      if (this.kbd && !this.kbd.shown && !this.menuOpen) this.onPointerAway?.()
    })
    strip.add_controller(motion)

    const scroll = new Gtk.EventControllerScroll({ flags: Gtk.EventControllerScrollFlags.VERTICAL })
    scroll.connect("scroll", (c: Gtk.EventControllerScroll, _dx: number, dy: number) => {
      this.scrolled(dy, c.get_unit() === Gdk.ScrollUnit.WHEEL ? "wheel" : "surface")
      return true
    })
    strip.add_controller(scroll)

    const click = new Gtk.GestureClick({ button: 0 })
    click.connect("pressed", (g: Gtk.GestureClick, _n: number, x: number, y: number) => {
      this.onPress?.()
      // the speaker disc is its own button: no activation, hold, drag or preview
      this.muting = g.get_current_button() === 1 ? (this.glyphAt(x, y)?.item.key ?? null) : null
      if (this.muting) {
        this.stopHold()
        this.pressed = null
        this.held = false
        this.onHoverEnd?.(this.muting)
        this.schedule()
        return
      }
      const hit = this.hitAt(x, y)
      this.held = false
      this.stopHold()
      if (!hit) {
        this.pressed = null
        // the hover region reaches past the body: a press there is nobody's (no menu, no action)
        const kind = pressKind(false, g.get_current_button(), this.current?.body ?? null, x, y)
        if (kind === "none") g.set_state(Gtk.EventSequenceState.DENIED)
        // the empty dock: the placeholder menu
        else if (!this.menuOpen) this.onMenu?.(null, this.menuAnchor(x, y), false)
        return
      }
      this.pressed = { key: hit.item.key, x, y }
      this.onHoverEnd?.(hit.item.key)
      if (g.get_current_button() === 1) {
        this.holdTimer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.hold, () => {
          this.holdTimer = 0
          this.held = true
          if (this.pressed) this.activate(this.pressed.key, { button: "right", shift: false, ctrl: false })
          this.schedule()
          return GLib.SOURCE_REMOVE
        })
      }
      this.schedule()
    })
    click.connect("released", (g: Gtk.GestureClick, _n: number, x: number, y: number) => {
      if (this.muting) {
        if (this.glyphAt(x, y)?.item.key === this.muting) toggleMute(this.muting)
        this.muting = null
        return
      }
      const p = this.pressed
      const held = this.held
      this.stopHold()
      this.pressed = null
      this.held = false
      this.schedule()
      if (!p || held) return
      const hit = this.hitAt(x, y)
      if (!hit || hit.item.key !== p.key) return
      const b = g.get_current_button()
      const mods = g.get_current_event_state()
      this.activate(p.key, {
        button: b === 2 ? "middle" : b === 3 ? "right" : "left",
        shift: !!(mods & Gdk.ModifierType.SHIFT_MASK),
        ctrl: !!(mods & Gdk.ModifierType.CONTROL_MASK),
      }, !!(mods & Gdk.ModifierType.ALT_MASK))
    })
    strip.add_controller(click)

    // a press that moves DRAG_SLOP becomes a drag of an app icon (reorder, remove) or a separator (resize)
    const drag = new Gtk.GestureDrag({ button: Gdk.BUTTON_PRIMARY })
    drag.connect("drag-begin", (_g: Gtk.GestureDrag, x: number, y: number) => {
      this.press = this.menuOpen || this.drag.active || this.glyphAt(x, y) ? null : { x, y, hit: this.hitAt(x, y) }
    })
    drag.connect("drag-update", (g: Gtk.GestureDrag, dx: number, dy: number) => {
      const press = this.press
      if (!press) return
      const at = { x: press.x + dx, y: press.y + dy }
      if (!this.drag.active) {
        if (Math.hypot(dx, dy) < DRAG_SLOP || this.held || this.menuOpen) return
        if (!this.beginDrag(press, at)) {
          this.press = null // not draggable: it stays a click
          return
        }
        g.set_state(Gtk.EventSequenceState.CLAIMED) // the click gesture is denied
      }
      this.dragTo(at)
    })
    drag.connect("drag-end", () => this.endDrag())
    drag.connect("cancel", () => this.endDrag(true))
    strip.add_controller(drag)

    // files, apps and folders dragged in from outside (Files, the launcher)
    const drop = new Gtk.DropTarget({ actions: Gdk.DragAction.COPY, preload: true })
    drop.set_gtypes([Gdk.FileList.$gtype, GObject.TYPE_STRING])
    // the default `accept` also wants the source's actions to include COPY, which Files' drags don't
    // (they offer MOVE only); a drop here never moves anything, so the formats are all that matters
    drop.connect("accept", (_t: Gtk.DropTarget, d: Gdk.Drop) => {
      const formats = d.get_formats()
      return formats.contain_gtype(Gdk.FileList.$gtype) || formats.contain_gtype(GObject.TYPE_STRING)
    })
    drop.connect("enter", (_t: Gtk.DropTarget, x: number, y: number) => this.dropMove(drop, x, y))
    drop.connect("motion", (_t: Gtk.DropTarget, x: number, y: number) => this.dropMove(drop, x, y))
    drop.connect("notify::value", () => this.dropIn && this.dropMove(drop, this.dropIn.at.x, this.dropIn.at.y))
    drop.connect("leave", () => this.dropEnd())
    drop.connect("drop", (_t: Gtk.DropTarget, value: unknown, x: number, y: number) => this.dropped(this.readPayload(value), x, y))
    strip.add_controller(drop)

    // the launcher's app rows come under their own mime type, which a DropTarget can't take: read by hand
    const apps = new Gtk.DropTargetAsync({ formats: Gdk.ContentFormats.new([APP_MIME]), actions: Gdk.DragAction.COPY })
    apps.connect("accept", (_t: Gtk.DropTargetAsync, d: Gdk.Drop) => d.get_formats().contain_mime_type(APP_MIME))
    apps.connect("drag-enter", (_t: Gtk.DropTargetAsync, d: Gdk.Drop, x: number, y: number) => this.dropMove(d, x, y))
    apps.connect("drag-motion", (_t: Gtk.DropTargetAsync, d: Gdk.Drop, x: number, y: number) => this.dropMove(d, x, y))
    apps.connect("drag-leave", () => this.dropEnd())
    apps.connect("drop", (_t: Gtk.DropTargetAsync, d: Gdk.Drop, x: number, y: number) => {
      readDropText(d, APP_MIME, (text) => {
        const read = { payload: text === null ? null : fromText(text), files: [], dirs: [] }
        d.finish(this.dropped(read, x, y) ? Gdk.DragAction.COPY : 0)
      })
      return true
    })
    strip.add_controller(apps)

    watchBadges()
    this.setBadges(badges.get(), false)
    this.cleanup.push(badges.subscribe(() => this.setBadges(badges.get(), true)))
    watchAudio()
    this.setAudio(audio.get(), false)
    this.cleanup.push(audio.subscribe(() => this.setAudio(audio.get(), true)))

    strip.onResize = () => this.schedule()
    const map = strip.connect("map", () => {
      this.region = ""
      this.schedule()
    })
    this.cleanup.push(() => strip.disconnect(map))
    this.ws = this.hypr.connect("notify::focused-workspace", () => this.schedule())
    this.cleanup.push(
      onLaunch((key) => {
        // `launching` also guards a double-click, so it is kept with the bounce off
        const hop = config.get().bounce && animationsOn()
        const now = nowMs()
        const it = this.list.find((i) => i.key === key)
        this.cancelLaunch(key)
        if (hop) this.hops.set(key, bounce(now, HOP_PERIOD))
        const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.launch, () => {
          this.launching.get(key)!.timer = 0
          this.finishLaunch(key, nowMs())
          this.schedule()
          return GLib.SOURCE_REMOVE
        })
        this.launching.set(key, { n: it?.kind === "app" ? it.app.windows.length : 0, timer })
        if (hop) this.schedule()
      }),
    )
  }

  private cancelLaunch(key: string) {
    const l = this.launching.get(key)
    if (l?.timer) GLib.source_remove(l.timer)
    this.launching.delete(key)
  }

  /** the launched app has a window (or we gave up): finish the hop in progress, then rest */
  private finishLaunch(key: string, now: number) {
    this.cancelLaunch(key)
    const b = this.hops.get(key)
    if (b) this.hops.set(key, bounceStop(b, now))
  }

  setItems(items: Item[]) {
    const now = nowMs()
    const animate = this.primed && animationsOn()
    const hop = animate && config.get().bounce
    const keys = items.map((i) => i.key)
    const want = new Set(keys)
    for (const i of items) this.last.set(i.key, i)
    for (const k of keys) {
      const r = this.presence.get(k)
      if (!r) this.presence.set(k, animate ? retarget(still(0), 1, now, ms(MOTION.enter), EASE.out) : still(1))
      else this.presence.set(k, retarget(r, 1, now, ms(MOTION.enter), easeOf(r)))
    }
    const all = withLeaving(this.shown.map((i) => i.key), keys)
    for (const k of all) {
      if (want.has(k)) continue
      const r = this.presence.get(k)
      if (animate && r) this.presence.set(k, retarget(r, 0, now, ms(MOTION.exit), easeOf(r)))
      else this.forget(k)
    }
    this.setShown(all.filter((k) => this.presence.has(k)))

    for (const i of items) {
      if (i.kind !== "app") continue
      const l = this.launching.get(i.key)
      if (l && i.app.windows.length > l.n) this.finishLaunch(i.key, now)
    }
    this.hopUrgent(items, now, hop)

    this.primed = true
    this.list = items
    this.region = ""
    this.fixed = null
    this.assets.clear()
    this.schedule()
    this.onItems?.()
  }

  // ── keyboard mode ─────────────────────────────────────────────────────────

  private realMotion(x: number, y: number) {
    const moved = this.seen && (this.seen.x !== x || this.seen.y !== y)
    this.seen = { x, y }
    const k = this.kbd
    if (!moved || !k?.shown || this.menuOpen) return
    // the pointer arrives as it does from the previews: the zoom glides over from the selection
    if (k.at) this.lastMain = valueAt(k.at, nowMs(), EASE.out)
    k.shown = false
    this.pointer = null
    this.hovering = true
  }

  /** what the keyboard can select: every item but the separators, in order */
  selectable(): { key: string; name: string; item: Item }[] {
    return this.list.filter((i) => i.kind !== "separator").map((i) => ({ key: i.key, name: nameOf(i) ?? "", item: i }))
  }

  get selected() {
    return this.kbd?.key ?? null
  }

  /** select `key` and magnify it as a pointer at its centre would; null: give the dock back to the pointer */
  select(key: string | null) {
    const k = this.kbd
    if (key === null) {
      if (!k) return
      if (k.shown && k.at) this.lastMain = valueAt(k.at, nowMs(), EASE.out)
      this.kbd = null
    } else {
      // previews and the name under a resting pointer give way
      if (!k?.shown) this.onHoverEnd?.(null)
      // from where the zoom is now, else it grows on the item itself
      const at = k?.shown ? k.at : this.hovering && this.lastMain !== null ? still(this.lastMain) : null
      this.kbd = { key, at, shown: true }
      this.hovered = null
      this.catchUp = still(0)
    }
    this.moved = true
    this.schedule()
  }

  /** the item went: keep the selection on `key` without taking it from the pointer */
  keepSelected(key: string) {
    if (this.kbd?.shown === false) this.kbd.key = key
    else if (this.kbd?.key !== key) this.select(key)
  }

  get frozen() {
    return this.menuOpen
  }

  /** three hops for an app that has just started asking for attention */
  private hopUrgent(items: Item[], now: number, hop: boolean) {
    const urgent = new Set<string>()
    for (const i of items) {
      if (i.kind !== "app" || !(this.asking.has(i.key) || i.app.windows.some((w) => w.urgent))) continue
      urgent.add(i.key)
      if (hop && !this.urgentNow.has(i.key)) this.hops.set(i.key, bounce(now, HOP_PERIOD, 3))
    }
    this.urgentNow = urgent
  }

  // only opacity moves: a changed number or value just shows
  private setBadges(all: Record<string, Badge>, animate: boolean) {
    const now = nowMs()
    const duration = animate ? ms(MOTION.fast) : 0
    for (const key of new Set([...this.marks.keys(), ...Object.keys(all)])) {
      const b = all[key]
      const m = this.marks.get(key) ?? { text: "", value: 0, badge: still(0), bar: still(0) }
      const text = b?.text ?? null
      const value = b?.progress ?? null
      this.marks.set(key, {
        text: text ?? m.text,
        value: value ?? m.value,
        badge: retarget(m.badge, text === null ? 0 : 1, now, duration, EASE.out),
        bar: retarget(m.bar, value === null ? 0 : 1, now, duration, EASE.out),
      })
    }
    this.asking = new Set(Object.keys(all).filter((k) => all[k].urgent))
    this.hopUrgent(this.list, now, animate && animationsOn() && config.get().bounce)
    this.schedule()
  }

  // only opacity moves: playing and muted swap at once
  private setAudio(all: Record<string, Sound>, animate: boolean) {
    const now = nowMs()
    const duration = animate ? ms(MOTION.fast) : 0
    for (const key of new Set([...this.sounds.keys(), ...Object.keys(all)])) {
      const was = this.sounds.get(key)
      const state = all[key]
      this.sounds.set(key, { state: state ?? was!.state, fade: retarget(was?.fade ?? still(0), state ? 1 : 0, now, duration, EASE.out) })
    }
    this.region = ""
    this.schedule()
  }

  /** the app whose speaker disc is under (x, y): a little larger than the disc, and only while it shows */
  private glyphAt(x: number, y: number): { item: Item; rect: Rect } | null {
    const f = this.current
    if (!f) return null
    // the last drawn lies on top
    for (let n = f.icons.length - 1; n >= 0; n--) {
      const i = f.icons[n]
      if (!i.audio || this.sounds.get(i.key)?.fade.to !== 1 || !inside(hitRect(this.strip.disc(i, f.size)), x, y)) continue
      return this.entries.find((e) => e.item.key === i.key) ?? null
    }
    return null
  }

  /** badges still fading. Apart from `animating`: a fade must not unsnap the icons */
  private fading(now: number) {
    for (const m of this.marks.values()) if (!done(m.badge, now) || !done(m.bar, now)) return true
    for (const a of this.sounds.values()) if (!done(a.fade, now)) return true
    return false
  }

  private forget(key: string) {
    this.presence.delete(key)
    this.last.delete(key)
    this.hops.delete(key)
    this.cancelLaunch(key)
  }

  private setShown(keys: string[]) {
    this.shown = keys.map((k) => this.last.get(k)!)
    this.shownSig = keys.join("\n")
  }

  /** textures arrived or the theme changed */
  invalidate() {
    for (const a of this.assets.values()) a.sig = "" // look the textures up again; the icons stay
    this.schedule()
  }

  // Same path for real motion and `dock debug pointer`. Entering the rest input region starts
  // hovering; the region then grows to the envelope, and only leaving it (null) stops hovering.
  setPointer(at: { x: number; y: number } | null) {
    if (!at) this.scroll = FRESH_SCROLL // a half-finished touchpad swipe doesn't outlive the pointer
    if (this.menuOpen) return
    if (this.drag.active) {
      this.pointer = at // the drag follows the gesture's own coordinates; hover resumes when it ends
      return
    }
    const from = this.pointer
    const same = at && this.pointer && at.x === this.pointer.x && at.y === this.pointer.y
    this.pointer = at
    if (!same) this.moved = true
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (at && W && H) {
      const to = toAxes(this.position, W, H, at.x, at.y)
      if (from && !same) {
        const was = toAxes(this.position, W, H, from.x, from.y)
        this.outward = to.cross - was.cross > Math.abs(to.main - was.main)
      }
      // back from the previews somewhere else along the dock: glide there, the shape was held
      if (!from && this.hovering && this.lastMain !== null) {
        const now = nowMs()
        const behind = this.lastMain + valueAt(this.catchUp, now, EASE.out) - to.main
        this.catchUp = retarget(still(behind), 0, now, ms(MOTION.base), EASE.out)
      }
      this.lastMain = to.main
    }
    const inside = at ? this.within(at, this.hovering) : this.hovering && this.previewing !== null
    if (!!inside !== this.hovering) {
      this.hovering = !!inside
      this.applyRegion()
      this.schedule()
    } else if (!same) this.schedule()
  }

  frame() {
    return this.current
  }

  /** this icon's previews are open (null: closed). The dock keeps its shape while the pointer is in them. */
  preview(key: string | null) {
    this.previewing = key
    if (!key && !this.pointer && !this.menuOpen) this.setPointer(null) // nothing holds the shape any more
    this.schedule()
  }

  /** a menu is open (or closed again): keep the magnification as it was, then let the pointer decide */
  freeze(on: boolean) {
    if (this.menuOpen === on) return
    this.pressed = null
    this.held = false
    this.stopHold()
    if (on) {
      this.menuOpen = true
    } else {
      this.menuOpen = false
      this.select(null) // a menu opened from the keyboard held the selection's shape
      this.setPointer(null) // the next motion over the dock hovers again
    }
    this.schedule()
  }

  /** `ags request dock debug menu <key>`; `settings` opens the settings page */
  openMenu(key: string): boolean {
    if (key === "settings") {
      // the placeholder, as a right-click in the middle of the empty dock opens it
      const b = this.current?.body
      if (!b || !this.onMenu) return false
      this.onMenu(null, this.menuAnchor(b.x + b.w / 2, b.y + b.h / 2), false)
      return true
    }
    const e = this.entries.find((x) => x.item.key === key)
    if (!e || !this.onMenu) return false
    this.activate(key, { button: "right", shift: false, ctrl: false })
    return true
  }

  /** `ags request dock debug stack <path>` */
  openStack(path: string): boolean {
    const e = this.entries.find((x) => x.item.kind === "stack" && x.item.path === path)
    if (!e) return false
    this.activate(e.item.key, { button: "left", shift: false, ctrl: false })
    return true
  }

  /** where `key`'s icon is (surface px), or null when it is not on screen */
  rectOf(key: string): Rect | null {
    return this.entries.find((x) => x.item.key === key)?.rect ?? null
  }

  // ── dragging (state and geometry live in drag.ts) ─────────────────────────

  get dragging() {
    return this.drag.active
  }

  /** an app icon is picked up (reorder), a separator is grabbed (resize), or the press stays a click */
  private beginDrag(press: { x: number; y: number; hit: { item: Item; rect: Rect } | null }, at: { x: number; y: number }): boolean {
    const hit = press.hit
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!hit || !W || !H) return false
    const f = this.fixedFor(W, H)
    const now = nowMs()
    if (hit.item.kind === "separator") {
      this.drag.beginResize({ press, position: this.position, size: f.size, W, H })
    } else if (draggable(hit.item)) {
      const { centres, from } = this.centresOf(f, hit.item.key)
      this.drag.beginReorder({ item: hit.item, rect: hit.rect, press, at, position: this.position, size: f.size, centres, from, now, W, H, removable: isRemovable(hit.item.key, config.get().pinned) })
    } else return false
    // the drag takes over from the click, the long press and the magnification
    this.stopHold()
    this.pressed = null
    this.held = false
    this.hovering = false
    this.applyRegion()
    this.onDrag?.(true, this.drag.kind as "reorder" | "resize")
    this.schedule()
    return true
  }

  /** the other icons' centres as they rest now: the drop index counts the ones the icon has passed; `from`: where `skip` was */
  private centresOf(f: Fixed, skip: string) {
    const centres: number[] = []
    let from = 0
    this.shown.forEach((item, n) => {
      if (!draggable(item) || this.presence.get(item.key)?.to === 0) return
      if (item.key === skip) from = centres.length
      else centres.push(f.rest.items[n].start + f.rest.items[n].size / 2)
    })
    return { centres, from }
  }

  private dragTo(at: { x: number; y: number }) {
    this.pointer = at
    this.moved = true
    this.drag.move(at, nowMs(), this.strip.get_width(), this.strip.get_height())
    this.schedule()
  }

  /** Escape, a cancelled gesture, or the dock going away: put everything back as it was */
  cancelDrag() {
    this.endDrag(true)
  }

  private endDrag(cancel = false) {
    const d = this.drag
    const kind = d.kind
    this.press = null // a cancelled drag stays over until the button is released
    if (!kind || kind === "drop") return // a drop from outside is the system's: it ends with leave or drop
    if (kind === "resize") {
      const want = d.want
      const changed = d.resized
      d.abort()
      if (changed && !cancel) update({ iconSize: want })
    } else this.dropIcon(cancel)
    this.onDrag?.(false, kind)
    this.setPointer(this.pointer) // hover resumes where the pointer is
    this.schedule()
  }

  /**
   * Let go of a lifted icon. Dropped in the row: `pinned` takes its new order. Dragged off the dock:
   * it is unpinned (a running app slides back into the running group). The ghost glides into the
   * icon's slot, or fades where it was dropped; the row's placeholders fade as the icon's own slot grows.
   */
  private dropIcon(cancel: boolean) {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    const now = nowMs()
    const { key, index, removal } = this.drag.release(now, W, H)
    const pinned = config.get().pinned
    const live = () => this.list.some((i) => i.key === key)
    const away = removal && !cancel
    if (live() && !cancel) {
      if (away) {
        this.presence.set(key, still(0)) // its slot closes at once; the ghost does the leaving
        if (pinned.includes(key)) update({ pinned: pinned.filter((k) => k !== key) })
      } else {
        const next = pinnedAfterDrop(pinned, this.list.filter(draggable).map((i) => i.key), key, index)
        if (next && next.join("\n") !== pinned.join("\n")) update({ pinned: next })
      }
    }
    if (live()) {
      if (!away) this.presence.set(key, retarget(still(0), 1, now, ms(MOTION.base), EASE.out))
      else if (this.presence.get(key)?.to !== 1) this.presence.set(key, retarget(still(0), 1, now, ms(MOTION.enter), EASE.out))
    }
    this.drag.settleInto(now, !away && live() ? this.slotRect(key, W, H) : null)
  }

  /** where `key` rests (surface coords), or null if it is not in the row */
  private slotRect(key: string, W: number, H: number): Rect | null {
    const f = this.fixedFor(W, H)
    const n = f.slots.findIndex((s) => s.key === key)
    if (n < 0) return null
    const m = metricsFor(f.size)
    return toRect(this.position, W, H, snap(f.rest.items[n].start, this.surfaceScale()), m.edge + m.pad, f.size, f.size)
  }

  // ── drops from outside ────────────────────────────────────────────────────

  private canOpenFiles(key: string) {
    let v = this.opens.get(key)
    if (v === undefined) this.opens.set(key, (v = acceptsFiles(key)))
    return v
  }

  /** the system's data as plain facts: what it is, and the files themselves */
  private readPayload(value: unknown): { payload: Payload | null; files: Gio.File[]; dirs: string[] } {
    if (typeof value === "string") return { payload: fromText(value), files: [], dirs: [] }
    const files = ((value as Gdk.FileList | null)?.get_files() ?? []).filter((f) => f.get_path())
    const entries = files.map((f) => ({ path: f.get_path()!, dir: f.query_file_type(Gio.FileQueryInfoFlags.NONE, null) === Gio.FileType.DIRECTORY }))
    return { payload: fromEntries(entries), files, dirs: entries.filter((e) => e.dir).map((e) => e.path) }
  }

  /** what is under (x, y), as dropModel wants it */
  private overAt(x: number, y: number): { over: Over; hit: { item: Item; rect: Rect } | null } {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    const hit = this.hitAt(x, y)
    const sep = this.entries.find((e) => e.item.key === "sep:right")
    let right = false
    if (sep && W && H) {
      const main = toAxes(this.position, W, H, x, y).main
      right = main >= toAxes(this.position, W, H, sep.rect.x + sep.rect.w / 2, sep.rect.y + sep.rect.h / 2).main
    }
    const kind = hit?.item.kind ?? null
    return { over: { kind, canOpen: hit?.item.kind === "app" && this.canOpenFiles(hit.item.key), right }, hit }
  }

  /** enter and motion: plan what a drop here would do, and show it */
  private dropMove(source: Gtk.DropTarget | Gdk.Drop, x: number, y: number): Gdk.DragAction {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!W || !H || this.drag.kind === "reorder" || this.drag.kind === "resize") return 0
    if (!this.dropIn) {
      this.dropIn = { at: { x, y }, read: false, reading: false, payload: null, plan: "none", icon: null }
      this.stopHold()
      this.pressed = null
      this.onHoverEnd?.(null)
      this.syncHold()
    }
    const d = this.dropIn
    d.at = { x, y }
    // preload: the data arrives a moment after the drag enters; until it does nothing is claimed
    if (!d.read && source instanceof Gtk.DropTarget) {
      const value = source.get_value() as unknown
      if (value !== null && value !== undefined) {
        d.read = true
        const { payload, files } = this.readPayload(value)
        d.payload = installedOnly(payload, isInstalled)
        // loaded now, so it is there to fall when it is let go
        if (files.length && !payload?.apps.length) iconTexture((d.icon = fileIcon(files[0].get_path()!)), this.filePx(W, H))
      }
    } else if (!d.read && !d.reading && source instanceof Gdk.Drop) {
      d.reading = true
      readDropText(source, APP_MIME, (text) => {
        if (this.dropIn !== d) return // it left meanwhile
        d.read = true
        d.payload = installedOnly(text === null ? null : fromText(text), isInstalled)
        this.dropMove(source, d.at.x, d.at.y)
      })
    }
    const { over, hit } = this.overAt(x, y)
    d.plan = d.read ? planDrop(d.payload, over) : "none"
    this.fx.aim(this.targetOf(d.plan, hit?.item ?? null))

    // resting on an app icon with files: bring the app forward (spring-load), whether or not it takes them
    const files = d.payload && !d.payload.apps.length && d.payload.files + d.payload.folders > 0
    this.springOn(files && hit?.item.kind === "app" ? hit.item.key : null)

    if (d.plan === "pin") {
      const now = nowMs()
      if (this.drag.kind === "drop") this.drag.move({ x, y }, now, W, H)
      else {
        const f = this.fixedFor(W, H)
        const key = d.payload!.apps[0]
        const skip = this.shown.some((i) => draggable(i) && i.key === key) ? key : ""
        const { centres } = this.centresOf(f, skip)
        this.drag.beginDrop({ key: skip, at: { x, y }, position: this.position, size: f.size, centres, now, W, H })
        this.hovering = false
        this.applyRegion()
      }
    } else this.endPlaceholder()
    this.schedule()
    // an undecided drop is accepted until the data says otherwise
    return !d.read || d.plan !== "none" ? Gdk.DragAction.COPY : 0
  }

  /** the icon that answers a drag which would do `plan` on `item` */
  private targetOf(plan: Plan, item: Item | null): Target | null {
    const text = item && dropText(plan, nameOf(item))
    if (!text) return null
    const takes = item.kind === "trash" || item.kind === "stack" || item.kind === "app"
    return { key: item.key, text, swell: takes, lid: item.kind === "trash" && hasLid() }
  }

  /** the dragged file's icon, in device px */
  private filePx(W: number, H: number) {
    return Math.round(this.fixedFor(W, H).size * this.surfaceScale())
  }

  /** the dock stays up while something is dragged over it, and until a dropped file is in */
  private syncHold() {
    const on = !!this.dropIn || this.fx.finishing(nowMs())
    if (on === this.dropHeld) return
    this.dropHeld = on
    this.onDrop?.(on)
  }

  /** the placeholder fades out; an app that had stepped out of the row grows back */
  private endPlaceholder() {
    if (this.drag.kind !== "drop") return
    const now = nowMs()
    const key = this.drag.endDrop(now)
    if (key && this.list.some((i) => i.key === key)) this.presence.set(key, retarget(still(0), 1, now, ms(MOTION.base), EASE.out))
  }

  private springOn(key: string | null) {
    if (this.spring?.key === key) return
    if (this.spring?.timer) GLib.source_remove(this.spring.timer)
    this.spring = null
    if (!key) return
    const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.spring, () => {
      if (this.spring) this.spring.timer = 0 // done: resting on the same icon doesn't focus again
      const item = this.list.find((i) => i.key === key)
      const win = item?.kind === "app" ? item.app.windows.find((w) => !w.minimized) : undefined
      if (win) focusWindow(win.address)
      return GLib.SOURCE_REMOVE
    })
    this.spring = { key, timer }
  }

  /** the drag left (or dropped): forget it */
  private dropEnd() {
    if (!this.dropIn) return
    this.dropIn = null
    this.springOn(null)
    this.fx.aim(null)
    this.endPlaceholder()
    this.syncHold()
    this.setPointer(null)
    this.schedule()
  }

  private dropped(read: { payload: Payload | null; files: Gio.File[]; dirs: string[] }, x: number, y: number): boolean {
    const d = this.dropIn
    const { files, dirs } = read
    const payload = installedOnly(read.payload, isInstalled)
    const { over, hit } = this.overAt(x, y)
    const plan = planDrop(payload, over)
    const at = this.drag.kind === "drop" ? this.drag.dropAt : -1
    const target = this.targetOf(plan, hit?.item ?? null)
    if (d && target?.swell && files.length) {
      const s = this.fixed?.size ?? 0
      this.fx.drop(target, d.icon ?? fileIcon(files[0].get_path()!), { x: x - s / 2, y: y - s / 2, w: s, h: s }, nowMs())
    }
    this.dropEnd()
    if (!d || !payload) return false
    if (plan === "pin") {
      const keys = payload.apps
      let apps = this.list.filter(draggable).map((i) => i.key)
      let pinned = config.get().pinned
      const index = at >= 0 ? at : apps.length
      keys.forEach((key, n) => {
        const next = pinnedAfterDrop(pinned, apps, key, index + n)
        if (!next) return
        pinned = next
        apps = placeAt(apps, key, index + n)
      })
      if (pinned.join("\n") !== config.get().pinned.join("\n")) update({ pinned })
      if (keys.length) takeAppDrop()
      return keys.length > 0
    }
    if (plan === "open" && hit?.item.kind === "app" && files.length) {
      launch(hit.item.key, { files })
      return true
    }
    if (plan === "stack") {
      const next = addStacks(config.get().stacks, dirs, GLib.get_home_dir())
      if (next !== config.get().stacks) update({ stacks: next })
      return dirs.length > 0
    }
    if (plan === "trash" && files.length) {
      trashFiles(files).catch(console.error)
      return true
    }
    return false
  }

  private setCursor(name: string | null) {
    if ((name ?? "") === this.cursor) return
    this.cursor = name ?? ""
    this.strip.set_cursor_from_name(name)
  }

  private scrolled(dy: number, unit: "wheel" | "surface") {
    if (this.menuOpen || !this.pointer) return
    const hit = this.hitAt(this.pointer.x, this.pointer.y)
    if (!hit || hit.item.kind !== "app") return
    const r = scrollBurst(this.scroll, hit.item.key, dy, unit, nowMs(), TIMING.scrollIdle)
    this.scroll = r.state
    if (!r.steps) return
    const shown = hit.item.app.windows.filter((w) => !w.minimized)
    if (!shown.length) return
    // focus lands a query later: a notch burst continues from the last target, not from the old focus
    const key = hit.item.key
    const live = this.cycling?.key === key && shown.some((w) => w.address === this.cycling!.address)
    const focused = activeAddress.get()
    let at = live ? this.cycling!.address : shown.some((w) => w.address === focused) ? focused! : shown[0].address
    for (let i = 0; i < Math.abs(r.steps); i++) at = cycle(shown, at, r.steps > 0 ? 1 : -1)
    if (this.cycling?.timer) GLib.source_remove(this.cycling.timer)
    const timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.scrollIdle, () => {
      this.cycling = null
      return GLib.SOURCE_REMOVE
    })
    this.cycling = { key, address: at, timer }
    focusWindow(at)
  }

  /** the resting body in screen (global) logical px; known before the surface is mapped */
  restBody(): Rect {
    const { x, y, w, h } = this.surfaceBox()
    const f = this.fixedFor(w, h)
    const m = metricsFor(f.size)
    const r = toRect(this.position, w, h, f.rest.start, m.edge, f.rest.end - f.rest.start, thickness(f.size))
    return { x: r.x + x, y: r.y + y, w: r.w, h: r.h }
  }

  /** the fitted icon size at rest */
  restSize(): number {
    const { w, h } = this.surfaceBox()
    return this.fixedFor(w, h).size
  }

  /** how far from the screen edge the largest possible icon reaches */
  menuExtent(): number {
    const { w, h } = this.surfaceBox()
    const f = this.fixedFor(w, h)
    const m = metricsFor(f.size)
    return m.edge + m.pad + Math.ceil(f.size * Math.max(1, f.mag))
  }

  /**
   * The surface in screen (global) logical px: the whole monitor until the strip has been allocated.
   * A side dock is anchored top and bottom, so Hyprland sizes it below the bar; it ends at the monitor's bottom.
   */
  private surfaceBox(): Rect {
    const g = this.monitor.get_geometry()
    const { w, h } = this.surface.w && this.surface.h ? this.surface : { w: g.width, h: g.height }
    return { x: g.x + (this.position === "right" ? g.width - w : 0), y: g.y + g.height - h, w, h }
  }

  /** where a placeholder menu hangs for a click at (x, y): on the body's edge, level with the click */
  private menuAnchor(x: number, y: number): Rect {
    const b = this.current?.body
    if (!b) return { x, y, w: 0, h: 0 }
    return this.position === "bottom" ? { x, y: b.y, w: 0, h: b.h } : { x: b.x, y, w: b.w, h: 0 }
  }

  /** the dock was hidden or is about to be shown: forget the pointer, hover and hops so it appears at rest */
  reset() {
    this.cancelDrag()
    this.stopHold()
    this.pressed = null
    this.held = false
    this.pointer = null
    this.lastMain = null
    this.hovering = false
    this.strength = still(0)
    this.catchUp = still(0)
    this.hops.clear()
    this.fx.abort()
    this.syncHold()
    this.hovered = null
    this.onHoverEnd?.(null)
    this.region = ""
    this.schedule()
  }

  hitAt(x: number, y: number): { item: Item; rect: Rect } | null {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!this.lay || !W || !H) return null
    const { main, cross } = toAxes(this.position, W, H, x, y)
    const n = hitTest(this.lay, main)
    if (n < 0) return null
    const size = this.fixed?.size ?? 0
    const m = metricsFor(size)
    // a magnified icon reaches past the body
    if (cross < 0 || cross > m.edge + Math.max(thickness(size), m.pad + this.lay.items[n].size)) return null
    const item = this.cells[n]
    if (!item || this.presence.get(item.key)?.to === 0) return null // a placeholder, gone or leaving
    return this.entries.find((e) => e.item === item) ?? null
  }

  /** keep `key`'s slot but draw nothing in it (null: nothing) */
  veil(key: string | null) {
    if (key === this.veiled) return
    this.veiled = key
    this.schedule()
  }

  /**
   * What the dock draws for `key` once everything is at rest, and the surface's origin it is relative to
   * (global logical px): where the minimize effect pours to and hands over. Under a resting pointer it
   * is where the icon is now, magnified.
   */
  landing(key: string): { icon: DrawIcon; size: number; origin: { x: number; y: number } } | null {
    const box = this.surfaceBox()
    const f = this.fixedFor(box.w, box.h)
    const n = f.slots.findIndex((s) => s.key === key)
    const item = this.shown.find((i) => i.key === key)
    if (n < 0 || !item) return null
    const scale = this.surfaceScale()
    const tex = this.assetFor(item, f.size, f.mag, scale)
    const m = metricsFor(f.size)
    const slot = f.rest.items[n]
    const resting = toRect(this.position, box.w, box.h, snap(slot.start, scale), m.edge + m.pad, slot.size, slot.size)
    const live = this.strength.to > 0 ? this.entries.find((e) => e.item.key === key)?.rect : undefined
    const crisp = live || tex.thumb ? null : pixelRect(this.position, resting, scale)
    const rect = live ?? crisp?.rect ?? resting
    // the textures the resting dock ends up with, decoded now: one still queued would stand in at another size
    const px = Math.round((tex.thumb ? cornerSize(f.size) : f.size) * scale)
    const mark = item.kind === "app" ? this.marks.get(key) : undefined
    const icon: DrawIcon = {
      ...PLAIN,
      key,
      rect,
      exact: crisp && tex.icon ? iconTextureNow(tex.icon, crisp.px) : null,
      rest: tex.icon ? iconTextureNow(tex.icon, px) : null,
      hi: tex.hi,
      thumb: tex.thumb,
      thumbRest: tex.thumbRest,
      scale: live ? rect.w / f.size : 1,
      opacity: 1,
      badge: mark?.badge.to ? mark.text : null,
      badgeAlpha: 1,
      progress: mark?.bar.to ? mark.value : null,
      progressAlpha: 1,
    }
    return { icon, size: f.size, origin: { x: box.x, y: box.y } }
  }

  rects() {
    return this.entries.map((e) => ({ key: e.item.key, kind: e.item.kind, rect: e.rect }))
  }

  schedule() {
    // a hidden dock does no work; the strip's `map` handler schedules again when it shows
    if (!this.strip.get_mapped()) return
    this.tickId ||= this.strip.add_tick_callback(this.tick)
  }

  // `late`: samples in the window above 1.5 x the frame period (the clock's refresh interval, else the p50)
  stats() {
    const p50 = this.intervalMs.pct(0.5)
    const period = this.period || p50
    return {
      ticks: this.ticks,
      draws: this.strip.draws,
      tickUs: { n: this.tickUs.total, p50: this.tickUs.pct(0.5), p99: this.tickUs.pct(0.99) },
      intervalMs: { n: this.intervalMs.total, p50, p99: this.intervalMs.pct(0.99), late: this.intervalMs.above(1.5 * period), period },
    }
  }

  dispose() {
    this.onDrop = null
    this.drag.abort()
    this.springOn(null)
    this.stopHold()
    if (this.cycling?.timer) GLib.source_remove(this.cycling.timer)
    if (this.tickId) this.strip.remove_tick_callback(this.tickId)
    this.tickId = 0
    for (const k of [...this.launching.keys()]) this.cancelLaunch(k)
    this.hypr.disconnect(this.ws)
    this.cleanup.forEach((f) => f())
    this.strip.onResize = null
  }

  private tick = (_w: Gtk.Widget, clock: Gdk.FrameClock) => {
    const t0 = GLib.get_monotonic_time()
    const now = clock.get_frame_time() / 1000
    if (!this.period) this.period = clock.get_refresh_info(0)[0] / 1000
    if (this.moved) {
      this.moved = false
      this.lastMoveAt = now
    }
    this.strength = retarget(this.strength, this.hovering || this.kbd?.shown ? 1 : 0, now, ms(MOTION.base), EASE.out)
    this.build(now)
    this.ticks++
    this.tickUs.push(GLib.get_monotonic_time() - t0)
    if (this.lastTick >= 0) this.intervalMs.push(now - this.lastTick)
    // keep running while the ramp moves or the pointer moved within the last MOTION.base:
    // a moving pointer is one frame-paced run, not a restart per event
    if (!done(this.strength, now) || now - this.lastMoveAt < ms(MOTION.base) || this.animating(now) || this.fading(now)) {
      this.lastTick = now
      return GLib.SOURCE_CONTINUE
    }
    this.lastTick = -1
    this.tickId = 0
    return GLib.SOURCE_REMOVE
  }

  /** presence ramps or hops still running (build() has already dropped the finished ones) */
  private animating(now: number) {
    if (this.hops.size || this.drag.busy(now) || this.fx.busy(now) || !done(this.catchUp, now)) return true
    if (this.kbd?.shown && this.kbd.at && !done(this.kbd.at, now)) return true
    for (const r of this.presence.values()) if (!done(r, now)) return true
    return false
  }

  /** forget what finished: hops that came to rest, items that finished leaving */
  private prune(now: number) {
    for (const [k, b] of this.hops) if (bounceDone(b, now)) this.hops.delete(k)
    const gone = this.shown.filter((i) => {
      const r = this.presence.get(i.key)
      return r && r.to === 0 && done(r, now)
    })
    if (!gone.length) return
    for (const i of gone) this.forget(i.key)
    this.setShown(this.shown.filter((i) => this.presence.has(i.key)).map((i) => i.key))
  }

  private stopHold() {
    if (this.holdTimer) GLib.source_remove(this.holdTimer)
    this.holdTimer = 0
  }

  /** what a click on `key` does */
  activate(key: string, click: Click, alt = false) {
    const item = this.list.find((i) => i.key === key)
    if (!item) return
    const rect = this.entries.find((e) => e.item.key === key)?.rect
    if (item.kind === "separator") {
      if (click.button === "right" && rect) this.onMenu?.(null, rect, false)
    } else if (item.kind === "app") {
      const a = guardLaunch(decide(item.app, click, activeAddress.get(), config.get().clickFocused), click, this.launching.has(key))
      if (a.type === "menu") rect && this.onMenu?.(key, rect, alt)
      else run(a, item.app)
    } else if (item.kind === "minimized") {
      if (click.button === "left" && !click.ctrl) restore([item.win.address], { still: true }).catch(console.error)
      else if (click.button !== "middle" && rect) this.onMenu?.(item.win.appKey, rect, alt)
    } else if (item.kind === "stack") {
      if (click.button === "left" && !click.ctrl) rect && this.onStack?.(item.path, rect)
      else if (click.button !== "middle" && rect) this.onMenu?.(item.key, rect, alt)
    } else if (item.kind === "trash") {
      if (click.button === "left" && !click.ctrl) openTrash()
      else if (click.button !== "middle" && rect) this.onMenu?.(item.key, rect, alt)
    }
  }

  private surfaceScale() {
    return this.strip.get_native()?.get_surface()?.get_scale() ?? this.monitor.get_scale()
  }

  private fixedFor(W: number, H: number): Fixed {
    const cfg = config.get()
    const mag = cfg.magnify ? cfg.magnification : 1
    const length = this.position === "bottom" ? W : H
    const sig = `${this.position}|${length}|${cfg.iconSize}|${mag}|${this.shownSig}`
    if (this.fixed?.sig === sig) return this.fixed
    const slots: Slot[] = this.shown.map((i) => ({ key: i.key, sep: i.kind === "separator" }))
    const size = fitIconSize(slots, cfg.iconSize, length, mag)
    this.fixed = { sig, slots, size, length, mag, rest: layout(slots, size, length) }
    this.region = ""
    return this.fixed
  }

  // the icon and its textures are looked up once, not per frame (desktop entries and icon names are slow)
  private assetFor(item: Item, size: number, mag: number, scale: number): Asset {
    const full = item.kind === "trash" && item.full
    const sig = `${size}|${mag}|${scale}|${full}`
    let a = this.assets.get(item.key)
    if (a && a.sig === sig && a.fresh) return a
    const icon = a && item.kind !== "trash" ? a.icon : iconOf(item) // the Trash has two
    // a leaving item's thumbnail is already dropped: it keeps the one it had
    const thumb = item.kind === "minimized" ? (thumbOf(item.win.address) ?? a?.thumb ?? null) : null
    let thumbRest = a?.thumbRest ?? null
    if (thumb && item.kind === "minimized") {
      const { picture } = thumbRects({ x: 0, y: 0, w: size, h: size }, 1, scale)
      thumbRest = thumbAt(item.win.address, Math.round(picture.w * scale)) ?? thumbRest
    }
    const px = thumb ? cornerSize(size) : size
    const rest = icon ? iconTexture(icon, Math.round(px * scale)) : null
    if (item.kind === "trash") this.lidArt(item, size, scale) // loaded before a drag needs it
    const hi = icon && mag > 1 ? iconTexture(icon, Math.round(px * mag * scale)) : null
    if (icon && mag > 1 && !thumb && rest && hi) warmIcon(icon, Math.round(size * scale), Math.round(size * mag * scale))
    // a new size's textures load lazily: the old ones (scaled) stand in, so the icons don't blink out
    a = { icon, sig, rest: rest ?? a?.rest ?? null, hi: hi ?? a?.hi ?? null, thumb, thumbRest, fresh: !icon || (!!rest && (mag <= 1 || !!hi)) }
    this.assets.set(item.key, a)
    return a
  }

  /** the Trash in two pieces, or null while they load or if the icon theme has none */
  private lidArt(item: Item, size: number, scale: number) {
    if (item.kind !== "trash" || !hasLid()) return null
    const px = Math.round(size * SWELL * scale)
    const can = iconTexture(themed(item.full ? "user-trash-full-can" : "user-trash-can"), px)
    const lid = iconTexture(themed("user-trash-lid"), px)
    return can && lid ? { can, lid } : null
  }

  private build(now: number) {
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!W || !H) return
    this.surface = { w: W, h: H }
    const position = this.position
    const cfg = config.get()
    this.prune(now)
    const drag = this.drag
    drag.step(now)
    const fx = this.fx
    fx.step(now)
    const list = this.shown
    const scale = this.surfaceScale()
    const f = this.fixedFor(W, H)
    const { mag } = f
    // a resize drag paints the size the dock would settle at, from the textures it already has
    const size = drag.resizing ? fitIconSize(f.slots, drag.want, f.length, mag) : f.size
    const k = size / f.size
    const strength = valueAt(this.strength, now, EASE.out)
    const kbd = this.kbd?.shown ? this.kbd : null
    if (kbd) {
      const n = f.slots.findIndex((s) => s.key === kbd.key)
      if (n >= 0) {
        const centre = f.rest.items[n].start + f.rest.items[n].size / 2
        kbd.at = kbd.at ? retarget(kbd.at, centre, now, ms(MOTION.fast), EASE.out) : still(centre)
      }
      if (kbd.at && !done(kbd.at, now)) this.lastMoveAt = now // sharpen only once it has arrived
    }
    const main = kbd?.at ? valueAt(kbd.at, now, EASE.out) : this.lastMain !== null ? this.lastMain + valueAt(this.catchUp, now, EASE.out) : null
    const at = strength > 0 ? main : null
    let busy = false
    for (const r of this.presence.values()) if (!done(r, now)) busy = true
    let slots = busy
      ? f.slots.map((s) => {
          const r = this.presence.get(s.key)
          return r ? { ...s, presence: valueAt(r, now, easeOf(r)) } : s
        })
      : f.slots
    let cells: (Item | null)[] = list
    if (drag.arranging) {
      const presence = (key: string) => {
        const r = this.presence.get(key)
        return r ? valueAt(r, now, easeOf(r)) : 1
      }
      const row = drag.arrange(list, presence, (key) => this.presence.get(key)?.to === 0, now)
      slots = row.slots
      cells = row.cells
    }
    if (fx.swollen) slots = slots.map((s) => ({ ...s, grow: fx.grow(s.key, now) }))
    const l = at === null && !busy && !drag.arranging && !fx.swollen && size === f.size ? f.rest : layout(slots, size, f.length, at, strength, mag)
    const settled = strength === 0 && !busy && !drag.busy(now) && !fx.swollen
    // nothing moves (at rest, or magnified under a pointer that stopped): icons go on whole pixels
    const calm = settled ? !this.hops.size : !busy && !drag.busy(now) && done(this.strength, now) && now - this.lastMoveAt >= TIMING.sharpen && !this.animating(now)
    // the zoom follows the pointer: whole pixels too, with the sizes warmIcon prepared, or it all looks blurry.
    // Not while icons hop, appear, swell or are dragged, where rounding would make them jitter.
    const zooming = !settled && !busy && !this.hops.size && !drag.busy(now) && !drag.arranging && !drag.resizing && !fx.swollen
    const m = metricsFor(size)
    const th = thickness(size)
    const workspace = this.hypr.focusedWorkspace?.id ?? -1
    const pos = (v: number) => (settled ? snap(v, scale) : v)

    const start = pos(l.start)
    const body = toRect(position, W, H, start, m.edge, pos(l.end) - start, th)
    const icons: DrawIcon[] = []
    const separators: Rect[] = []
    const entries: Entry[] = []
    l.items.forEach((p, n) => {
      const item = cells[n]
      if (!item) return // a placeholder
      const main = pos(p.start)
      if (p.sep) {
        const line = pos(p.start + p.size / 2 - 0.5)
        const r = toRect(position, W, H, line, m.edge + th * 0.2, 1, th * 0.6)
        separators.push(r)
        entries.push({ item, rect: r })
        return
      }
      if (drag.hides(item.key)) return // the ghost is settling into this slot
      if (item.key === this.veiled) return void entries.push({ item, rect: toRect(position, W, H, main, m.edge + m.pad, p.size, p.size) })
      const tex = this.assetFor(item, f.size, mag, scale)
      if (!tex.icon) return
      const wins = item.kind === "app" ? item.app.windows : []
      const mark = item.kind === "app" ? this.marks.get(item.key) : undefined
      const badgeAlpha = mark ? valueAt(mark.badge, now, EASE.out) : 0
      const progressAlpha = mark ? valueAt(mark.bar, now, EASE.out) : 0
      const sound = item.kind === "app" ? this.sounds.get(item.key) : undefined
      const audioAlpha = sound ? valueAt(sound.fade, now, EASE.out) : 0
      const resting = Math.abs(p.scale - 1) < 0.001 && p.presence >= 1
      const hop = this.hops.get(item.key)
      const lift = hop ? bounceHeight(hop, now) * size * HOP_HEIGHT : 0
      const rect = toRect(position, W, H, main, m.edge + m.pad + lift, resting ? size : p.size, resting ? size : p.size)
      entries.push({ item, rect })
      const open = item.kind === "trash" ? fx.lidAt(now) : 0
      const art = open > 0 ? this.lidArt(item, f.size, scale) : null
      if (fx.falling?.key === item.key) {
        // behind the icon it falls into, so the can hides it
        const fall = fx.fallen(swollen(position, rect, size * SWELL), now)!
        icons.push({ ...PLAIN, key: "dropped", rect: fall.rect, rest: iconTexture(fx.falling.icon, this.filePx(W, H)), scale: fall.rect.w / size, opacity: fall.opacity })
      }
      const crisp = (calm || zooming) && !tex.thumb ? pixelRect(position, rect, scale) : null // thumbRects places thumbnails
      icons.push({
        key: item.key,
        rect: crisp?.rect ?? rect,
        // magnified sizes are rarely cached: queued one by one they would sharpen visibly late
        exact: crisp && (settled ? iconTexture : calm ? iconTextureNow : iconTextureCached)(tex.icon, crisp.px),
        rest: tex.rest,
        hi: tex.hi,
        thumb: tex.thumb,
        thumbRest: tex.thumbRest,
        scale: (resting ? 1 : p.scale) * k,
        presence: p.presence,
        opacity: p.presence * (this.pressed?.key === item.key ? PRESSED_OPACITY : 1),
        dots: {
          n: cfg.indicators && p.presence >= 1 ? Math.min(wins.length, 3) : 0,
          here: wins.some((w) => w.workspaceId === workspace),
          urgent: this.asking.has(item.key) || wins.some((w) => w.urgent),
        },
        badge: badgeAlpha > 0 ? mark!.text : null,
        badgeAlpha,
        progress: progressAlpha > 0 ? mark!.value : null,
        progressAlpha,
        audio: audioAlpha > 0 ? sound!.state : null,
        audioAlpha,
        lid: art && { ...art, open },
      })
    })
    // the lifted icon is drawn last; "Remove" says letting go would unpin it
    const ghost = drag.ghost(now, strength, W, H)
    if (ghost && drag.item) {
      const tex = this.assetFor(drag.item, f.size, mag, scale)
      icons.push({
        ...PLAIN,
        key: drag.item.key,
        rect: ghost.rect,
        rest: tex.rest,
        hi: tex.hi,
        scale: ghost.scale,
        opacity: ghost.opacity,
      })
    }
    this.lay = l
    this.cells = cells
    this.entries = entries

    const chosen = kbd && !this.menuOpen ? (entries.find((e) => e.item.key === kbd.key) ?? null) : null
    const pointing = !kbd && this.pointer && !this.menuOpen && !drag.active ? this.pointer : null
    // hit against the discs of the frame being built
    this.current = { position, body, radius: m.radius, pad: m.pad, size, icons, plate: null, separators, label: null }
    const glyph = pointing ? this.glyphAt(pointing.x, pointing.y) : null
    const over = kbd ? chosen : (glyph ?? (pointing ? this.hitAt(pointing.x, pointing.y) : null))
    if (this.kbd && !kbd && over && over.item.kind !== "separator") this.kbd.key = over.item.key
    // not while the icons still glide under the pointer: it would name the ones passing by
    // resting on the speaker disc is not resting on the app: previews don't open for it, and open ones close
    const hover = glyph ? null : over
    if (!kbd && done(this.catchUp, now) && (hover?.item.key ?? null) !== this.hovered) {
      this.hovered = hover?.item.key ?? null
      this.onHover?.(hover?.item ?? null, this.outward)
    }
    const previewed = this.previewing && entries.find((e) => e.item.key === this.previewing)
    if (previewed) this.onFollow?.(previewed.rect)
    const drop = fx.labelAt(now)
    const dropAt = drop && entries.find((e) => e.item.key === drop.target.key)?.rect
    const mutes = glyph && `${streamsOf(glyph.item.key)?.muted ? "Unmute" : "Mute"} ${nameOf(glyph.item)}`
    const text = drag.removes ? "Remove" : mutes && !fx.falling ? mutes : over && !fx.falling && over.item.key !== this.previewing ? nameOf(over.item) : null
    const anchor = drag.removes ? ghost?.rect : over?.rect
    const label =
      drop && dropAt
        ? {
            text: drop.target.text,
            anchor: labelAnchor(position, drop.target.swell ? swollen(position, dropAt, size * SWELL) : dropAt, drop.target.lid),
            opacity: drop.opacity,
          }
        : text && anchor
          ? { text, anchor, opacity: 1 }
          : null
    this.setCursor(drag.resizing || over?.item.kind === "separator" ? RESIZE_CURSOR[position] : null)


    // with nothing magnified, a plate says which one: 1px in from the body's edge, so the running dot
    // lies on it, with corners concentric with the body's
    const grow = m.pad - 1
    const plate =
      chosen && mag <= 1
        ? { rect: { x: chosen.rect.x - grow, y: chosen.rect.y - grow, w: chosen.rect.w + 2 * grow, h: chosen.rect.h + 2 * grow }, radius: m.radius - 1 }
        : null
    this.current = { position, body, radius: m.radius, pad: m.pad, size, icons, plate, separators, label }
    this.strip.setFrame(this.current)
    // not from inside the frame: letting go of the dock may hide it
    if (this.dropHeld && !this.dropIn && !fx.finishing(now)) GLib.idle_add(GLib.PRIORITY_DEFAULT, () => (this.syncHold(), GLib.SOURCE_REMOVE))
    this.applyRegion()
  }

  // the rest body stretched to the screen edge (the gap below it stays clickable), or while
  // hovering the whole magnified envelope; the rest passes through
  private regionRect(hover: boolean): Rect | null {
    const f = this.fixed
    const W = this.strip.get_width()
    const H = this.strip.get_height()
    if (!f || !W || !H) return null
    const m = metricsFor(f.size)
    const th = thickness(f.size)
    const grow = hover ? SPREAD * (f.mag - 1) * f.size : 0
    const a = Math.max(0, f.rest.start - grow)
    const b = Math.min(f.length, f.rest.end + grow)
    const tall = Math.max(hover ? f.mag : 1, this.fx.swollen ? SWELL : 1)
    // a speaker disc reaches past its icon's top: its whole hit area must take the pointer
    let past = 0
    if ([...this.sounds.values()].some((a) => a.fade.to === 1)) {
      const d = badgeMetrics(f.size)
      const hit = hitRect({ x: 0, y: -d.over, w: d.h, h: d.h })
      past = -hit.y * tall
    }
    const across = Math.max(m.edge + th, m.edge + m.pad + f.size * tall + past)
    return toRect(this.position, W, H, a, 0, b - a, across)
  }

  /** is the pointer inside the rest region (or, once hovering, the envelope)? */
  private within(at: { x: number; y: number }, hover: boolean) {
    const r = this.regionRect(hover)
    return !!r && at.x >= r.x && at.x < r.x + r.w && at.y >= r.y && at.y < r.y + r.h
  }

  private applyRegion() {
    const surface = this.strip.get_native()?.get_surface()
    const r = this.regionRect(this.hovering)
    if (!surface || !r) return
    const sig = `${this.strip.get_width()}x${this.strip.get_height()}:${r.x},${r.y},${r.w},${r.h}`
    if (sig === this.region) return
    this.region = sig
    const region = new cairo.Region()
    region.unionRectangle({ x: Math.floor(r.x), y: Math.floor(r.y), width: Math.ceil(r.w), height: Math.ceil(r.h) })
    surface.set_input_region(region)
    this.strip.queue_draw()
  }
}
