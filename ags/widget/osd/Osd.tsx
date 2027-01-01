import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import { timeout } from "ags/time"
import { animationsOn, MOTION, EASE } from "../common/motion"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import AstalWp from "gi://AstalWp"
import { ledEvents, type Leds } from "./model"
import { volumeGlyph } from "../common/icons"
import { dockInset } from "../dock/visibility"
import { readText } from "../../service/stateFile"
import { clamp01 } from "../../service/values"

// Material Symbols names, drawn in outline by the menus' `.mb-i` (styles/_barmenu.scss)
const G = {
  speaker: "volume_up", sun: "light_mode",
  mic: "mic", micOff: "mic_off", lock: "lock", unlock: "lock_open", kbd: "keyboard",
}

// first /sys/class/leds/<name> whose name ends with `suffix`, or null on machines without one
function ledDir(suffix: string): string | null {
  try {
    const dir = GLib.Dir.open("/sys/class/leds", 0)
    for (let name = dir.read_name(); name; name = dir.read_name())
      if (name.endsWith(suffix)) return `/sys/class/leds/${name}`
  } catch {}
  return null
}

const readInt = (path: string | null) => {
  const text = path && readText(path)
  return text ? parseInt(text) : null
}

let showBrightnessFn = () => {}
export const showBrightness = () => showBrightnessFn()

export default function Osd() {
  let win: Astal.Window
  let card: Gtk.Box
  let icon: Gtk.Label
  let pct: Gtk.Label
  let bar: Gtk.ProgressBar

  let hideTimer: { cancel: () => void } | null = null
  let ready = false
  timeout(1500, () => (ready = true)) // ignore startup noise

  // smooth bar tween, synced to the frame clock
  let cur = 0, from = 0, to = 0, t0 = 0, ticking = false
  const animateTo = (v: number) => {
    from = cur; to = v; t0 = GLib.get_monotonic_time()
    if (!animationsOn() && !ticking) {
      bar.fraction = cur = v
      return
    }
    if (ticking) return
    ticking = true
    // frame times share the monotonic clock, and land on actual frame boundaries
    bar.add_tick_callback((_w, clock) => {
      const p = Math.min(1, Math.max(0, clock.get_frame_time() - t0) / (MOTION.base * 1000))
      const e = EASE.out(p)
      cur = from + (to - from) * e
      bar.fraction = cur
      if (p >= 1) { ticking = false; return GLib.SOURCE_REMOVE }
      return GLib.SOURCE_CONTINUE
    })
  }

  // instant; Hyprland fades the last frame out
  const hide = () => (win.visible = false)

  const show = (glyph: string, value: number, dim = false) => {
    value = clamp01(value)
    icon.label = glyph
    // muted: the level stays visible but greyed, the value reads as a dash
    pct.label = dim ? "—" : `${Math.round(value * 100)}%`
    dim ? card.add_css_class("dim") : card.remove_css_class("dim")
    bar.visible = true
    pct.xalign = 1
    pct.hexpand = false
    card.remove_css_class("text")
    present(value)
  }

  // a message instead of a level: mic muted, caps lock, output device
  const showText = (glyph: string, text: string) => {
    icon.label = glyph
    pct.label = text
    card.remove_css_class("dim")
    bar.visible = false
    pct.xalign = 0
    pct.hexpand = true
    card.add_css_class("text")
    present(null)
  }

  const present = (value: number | null) => {
    hideTimer?.cancel()
    if (!win.visible) {
      if (value !== null) {
        cur = value
        bar.fraction = value // appear at the right value, no sweep from the old one
      }
      win.visible = true
    } else if (value !== null) {
      animateTo(value)
    }
    hideTimer = timeout(1600, hide)
  }

  // Volume: react to any change
  const speaker = AstalWp.get_default()?.audio.defaultSpeaker
  let deviceSwitchedAt = 0
  if (speaker) {
    const onVol = () => {
      // a device switch also changes volume; keep the device name on screen
      if (!ready || Date.now() - deviceSwitchedAt < MOTION.base) return
      show(volumeGlyph(speaker.volume, speaker.mute), speaker.volume, speaker.mute)
    }
    speaker.connect("notify::volume", onVol)
    speaker.connect("notify::mute", onVol)
    speaker.connect("notify::description", () => {
      if (!ready || !speaker.description) return
      deviceSwitchedAt = Date.now()
      showText(G.speaker, speaker.description)
    })
  }

  // Mic: the mute key, or anything else that mutes it
  const mic = AstalWp.get_default()?.audio.defaultMicrophone
  mic?.connect("notify::mute", () => {
    if (ready) showText(mic.mute ? G.micOff : G.mic, mic.mute ? "Mic muted" : "Mic on")
  })

  // Caps Lock and keyboard backlight change outside any app's view, so poll the LEDs.
  // These are sysfs reads, not processes.
  const caps = ledDir("::capslock")
  const kbd = ledDir("::kbd_backlight")
  const readLeds = (): Leds => ({
    caps: caps ? readInt(`${caps}/brightness`) === 1 : null,
    kbd: readInt(kbd && `${kbd}/brightness`),
    kbdMax: readInt(kbd && `${kbd}/max_brightness`),
  })
  if (caps || kbd) {
    let leds = readLeds()
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, 250, () => {
      const next = readLeds()
      if (ready)
        for (const e of ledEvents(leds, next))
          e.kind === "caps"
            ? showText(e.on ? G.lock : G.unlock, e.on ? "Caps Lock on" : "Caps Lock off")
            : show(G.kbd, e.value)
      leds = next
      return GLib.SOURCE_CONTINUE
    })
  }

  // Brightness: called via `ags request osd-brightness`
  showBrightnessFn = () => {
    execAsync(["sh", "-c", "brightnessctl -m | cut -d, -f4 | tr -d %"])
      .then((out) => show(G.sun, parseInt(out.trim()) / 100))
      .catch(console.error)
  }

  return (
    <window
      $={(self) => (win = self)}
      visible={false}
      name="osd"
      namespace="osd"
      class="Osd"
      layer={Astal.Layer.OVERLAY}
      anchor={Astal.WindowAnchor.BOTTOM}
      marginBottom={dockInset}
      exclusivity={Astal.Exclusivity.IGNORE}
      application={app}
    >
      <box $={(self) => (card = self)} class="mb-menu osd-card">
        <label $={(self) => (icon = self)} class="mb-i" />
        <Gtk.ProgressBar $={(self) => (bar = self)} class="osd-bar" hexpand valign={Gtk.Align.CENTER} />
        {/* a long device name must not stretch the card: the window would never shrink back */}
        <label $={(self) => (pct = self)} class="osd-pct" ellipsize={Pango.EllipsizeMode.END} maxWidthChars={20} xalign={1} />
      </box>
    </window>
  )
}