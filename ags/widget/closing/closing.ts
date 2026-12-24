import GLib from "gi://GLib"
import GLibUnix from "gi://GLibUnix"
import GObject from "gi://GObject"
import Pango from "gi://Pango"
import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import AstalHyprland from "gi://AstalHyprland"
import { POWER } from "../../service/powerModel.ts"
import { playSound } from "../../service/sound"
import { appIcon, appName } from "../common/appIcon"
import { animationsOn, MOTION } from "../common/motion"
import { CLOSING } from "../common/motionTokens.ts"
import { black, paintMark, paintWall, rect, type Wall, wallpaper } from "../common/wall.ts"
import { appKeyOf, closeWindow, focusWindow, refresh, windows } from "../dock/service.ts"
import { openingBox } from "../lock/lockModel.ts"
import { appsOf, closingAt, type Ending, LENGTH, type OpenApp, wording } from "./closingModel.ts"

// The end of the session: every window is asked to close, and once the last one is gone the desktop closes into
// the mark on black, the way it opened (lock.screen). An app that stays open holds it up for as long as it likes:
// the desktop stays usable, and a card names the app. Only "Anyway" goes on without it.

const SHADOW = 30, TOP = 40, WIDTH = 380 // the card's, as the password prompt's (auth/prompt.ts)
const LATE = 1500 // ms on top of the scene: no frames come while the session is locked or a screen sleeps
const STUCK = 20000 // ms after the command: still here, so it didn't work

const sleep = (ms: number) =>
  new Promise<void>((done) => GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => (done(), GLib.SOURCE_REMOVE)))

// ── the scene

class ClosingScene extends Gtk.Widget {
  static {
    GObject.registerClass({ GTypeName: "TacetClosingScene" }, this)
  }
  wall!: Wall
  ms = 0

  /** resolves when the mark has rested */
  play() {
    return new Promise<void>((done) => {
      let start = 0
      this.add_tick_callback((_, clock) => {
        const now = clock.get_frame_time() / 1000
        start ||= now
        // without animations: the mark at once, for the same rest
        this.ms = now - start + (animationsOn() ? 0 : LENGTH - CLOSING.rest)
        this.queue_draw()
        if (this.ms < LENGTH) return GLib.SOURCE_CONTINUE
        done()
        return GLib.SOURCE_REMOVE
      })
    })
  }

  vfunc_snapshot(s: Gtk.Snapshot) {
    const w = this.get_width(), h = this.get_height()
    if (!w || !h) return
    const { cover, open, wall } = closingAt(this.ms)
    const b = openingBox(open, { w, h })
    if (cover < 1) {
      // the desktop still shows inside the box: black only around it
      s.append_color(black(1), rect({ x: 0, y: 0, w, h: b.y }))
      s.append_color(black(1), rect({ x: 0, y: b.y + b.h, w, h: h - b.y - b.h }))
      s.append_color(black(1), rect({ x: 0, y: b.y, w: b.x, h: b.h }))
      s.append_color(black(1), rect({ x: b.x + b.w, y: b.y, w: w - b.x - b.w, h: b.h }))
    } else paintMark(s, w, h)
    s.push_clip(rect(b))
    s.push_opacity(cover < 1 ? cover : wall)
    paintWall(s, this.wall, w, h, 0)
    s.pop()
    s.pop()
  }
}

const { TOP: UP, BOTTOM, LEFT, RIGHT } = Astal.WindowAnchor

/**
 * At the end every program gets SIGTERM at once, and the shell would be gone before Hyprland: the bare desktop
 * would flash up. So the mark holds on; the shell ends when Hyprland takes the display away.
 */
function holdOn() {
  const ids = [1, 2, 15].map((signal) => GLibUnix.signal_add(GLib.PRIORITY_DEFAULT, signal, () => GLib.SOURCE_CONTINUE))
  return () => ids.forEach((id) => GLib.source_remove(id))
}

async function finish(op: Ending) {
  const letGo = holdOn()
  const scenes: ClosingScene[] = []
  const wins = app.get_monitors().map((gdkmonitor) => {
    const scene = new ClosingScene({ hexpand: true, vexpand: true })
    scene.wall = wallpaper(gdkmonitor.get_connector())
    scenes.push(scene)
    const win = new Astal.Window({
      application: app, gdkmonitor, namespace: "closing", cssClasses: ["Closing"], layer: Astal.Layer.OVERLAY,
      exclusivity: Astal.Exclusivity.IGNORE, keymode: Astal.Keymode.NONE, anchor: UP | BOTTOM | LEFT | RIGHT, child: scene,
    })
    win.set_cursor_from_name("none")
    return win
  })
  const played = Promise.all(scenes.map((s) => s.play()))
  wins.forEach((w) => w.present())
  playSound("close")
  await Promise.race([played, sleep(LENGTH + LATE)])

  let why = ""
  try {
    const out = await execAsync(POWER[op].cmd)
    if (op === "logout" && out.trim() !== "ok") why = out.trim()
  } catch (e) {
    why = e instanceof Error ? e.message : String(e)
  }
  if (!why) await sleep(STUCK)
  // still here: give the desktop back
  letGo()
  wins.forEach((w) => w.destroy())
  console.error(`closing: ${op} failed:`, why || "nothing happened")
  execAsync(["notify-send", "-a", "Power", wording(op, []).failed, why || "The system didn’t respond."]).catch(console.error)
}

// ── the card

type Card = { update(op: Ending, apps: OpenApp[]): void; close(): void }

function showCard(cancel: () => void, anyway: () => void): Card {
  const label = (css: string) =>
    new Gtk.Label({ cssClasses: [css], xalign: 0, wrap: true, wrapMode: Pango.WrapMode.WORD_CHAR, widthChars: 1, maxWidthChars: 1, hexpand: true })
  const title = label("title"), message = label("message")
  const rows = new Gtk.Box({ cssClasses: ["rows"], orientation: Gtk.Orientation.VERTICAL })
  const no = new Gtk.Button({ label: "Cancel" }), yes = new Gtk.Button()
  no.connect("clicked", cancel)
  yes.connect("clicked", anyway)
  const acts = new Gtk.Box({ cssClasses: ["acts"], spacing: 8, halign: Gtk.Align.END })
  acts.append(no)
  acts.append(yes)
  const card = new Gtk.Box({ cssClasses: ["auth-card", "closing-card"], orientation: Gtk.Orientation.VERTICAL, valign: Gtk.Align.START, widthRequest: WIDTH })
  for (const w of [title, message, rows, acts]) card.append(w)

  const monitors = app.get_monitors()
  const focused = AstalHyprland.get_default().get_focused_monitor()?.get_name()
  const win = new Astal.Window({
    application: app, gdkmonitor: monitors.find((m) => m.get_connector() === focused) ?? monitors[0], namespace: "closing-card",
    cssClasses: ["Auth"], layer: Astal.Layer.OVERLAY, exclusivity: Astal.Exclusivity.IGNORE,
    keymode: Astal.Keymode.NONE, // the keyboard stays with the app that asks about its work
    anchor: UP, marginTop: TOP - SHADOW, child: card,
  })
  let shown = ""
  return {
    update(op, apps) {
      const names = apps.map((a) => appName(a.cls) ?? a.cls)
      const words = wording(op, names)
      title.set_label(words.title)
      message.set_label(words.message)
      yes.set_label(words.anyway)
      win.update_property([Gtk.AccessibleProperty.LABEL], [words.title])
      const key = apps.map((a) => a.address).join()
      if (key !== shown) {
        shown = key
        for (let c = rows.get_first_child(); c; c = rows.get_first_child()) rows.remove(c)
        apps.forEach((a, i) => {
          const line = new Gtk.Box({ spacing: 10 })
          const icon = appIcon(a.cls)
          if (icon) line.append(new Gtk.Image({ gicon: icon, pixelSize: 24 }))
          line.append(new Gtk.Label({ label: names[i], xalign: 0, hexpand: true, ellipsize: Pango.EllipsizeMode.END }))
          line.append(new Gtk.Label({ label: "Show", cssClasses: ["show"] }))
          const row = new Gtk.Button({ child: line, cssClasses: ["row"] })
          row.connect("clicked", () => focusWindow(a.address))
          rows.append(row)
        })
      }
      win.present()
    },
    close: () => win.destroy(),
  }
}

// ── the wait

type Wait = { op: Ending; change(op: Ending): void }
let ending: Wait | null = null

/** asks every window to close, then plays the scene and ends the session */
export async function endSession(op: Ending) {
  if (ending) return ending.change(op) // a second pick while waiting: the last one counts
  let changed = () => {}
  const now: Wait = { op, change: (next) => ((now.op = next), changed()) }
  ending = now
  try {
    await refresh()
    const open = windows.get()
    if (open.length) {
      open.forEach((w) => closeWindow(w.address))
      const how = await new Promise<"closed" | "anyway" | "cancel">((done) => {
        let card: Card | null = null
        const end = (how: "closed" | "anyway" | "cancel") => {
          unsubscribe()
          if (timer) GLib.source_remove(timer)
          card?.close()
          done(how)
        }
        changed = () => {
          const list = windows.get()
          if (!list.length) end("closed")
          else card?.update(now.op, appsOf(list, (cls) => appKeyOf([cls])))
        }
        const unsubscribe = windows.subscribe(() => changed())
        let timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, CLOSING.ask, () => {
          timer = 0
          card = showCard(() => end("cancel"), () => end("anyway"))
          changed()
          return GLib.SOURCE_REMOVE
        })
        changed() // they may be gone already
      })
      changed = () => {}
      if (how === "cancel") return
      if (how === "closed") await sleep(MOTION.exit) // the last window's own way out
    }
    await finish(now.op)
  } catch (e) {
    console.error("closing:", e)
  } finally {
    ending = null
  }
}

/** `ags request closing <op>`, in the lab only: there systemctl is a stub, and hyprctl ends the lab's own session */
export function closingDemo(op?: string): string {
  if (!GLib.getenv("DOCKLAB_DIR")) return "lab only"
  if (op !== "logout" && op !== "reboot" && op !== "shutdown") return "logout, reboot or shutdown"
  endSession(op)
  return "ok"
}
