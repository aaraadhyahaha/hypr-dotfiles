import { createBinding, createComputed, type Accessor } from "ags"
import { timeout } from "ags/time"
import AstalMpris from "gi://AstalMpris"
import AstalNotifd from "gi://AstalNotifd?version=0.1"
import AstalWp from "gi://AstalWp?version=0.1"
import { awake, caffeineOn, setCaffeine } from "../../../service/caffeine"
import { recording } from "../../../service/recorder"
import { volumeIcon } from "../../common/icons"
import { LAYER_GONE, MOTION } from "../../common/motion"
import { pickPlayer } from "../../media/model"
import { openShot } from "../../screenshot/Screenshot"
import { openSettings } from "../../settings/open"
import type { Item, Menu, Player, Row, Title } from "../menu/types"
import { brightness, changeBrightness, hasBacklight, refreshBrightness } from "./brightness"
import { checkNight, nightOn, setNight } from "./cc"
import { besideRows, readingOf } from "./ccMenuModel"
import { LOCK, LOG_OUT, RESTART, SHUT_DOWN, SLEEP } from "./powerItems"

// The Control Center (cc.menu): one more menu of the bar, so a row does one thing. A chevron opens at the
// side what the bar's own Sound, Wi-Fi or Bluetooth menu shows (their switches are there); a switch flips
// and the menu stays open.

const WIDTH = 280
const sep: Row = { kind: "sep" }

// AstalWp's stand-ins for whichever device is the default
const audio = AstalWp.get_default()?.audio
const speaker = audio?.defaultSpeaker
const mic = audio?.defaultMicrophone
const setVolume = (v: number) => {
  if (!speaker) return
  speaker.volume = v
  if (speaker.mute && v > 0) speaker.mute = false
}

/** one volume slider for each app that plays */
function appRows(): Row[] {
  const streams = (audio?.streams ?? []).filter((s) => s.mediaClass === AstalWp.MediaClass.STREAM_OUTPUT_AUDIO)
  if (!streams.length) return []
  return [
    sep,
    { kind: "label", text: "Applications" },
    ...streams.map((s): Row => ({
      kind: "slider", id: String(s.id),
      name: s.get_pw_property("application.name") || s.name || s.description || "App",
      value: createBinding(s, "volume"), set: (v) => (s.volume = v),
    })),
  ]
}

function player(): Accessor<Player | null> {
  const players = createBinding(AstalMpris.get_default(), "players")
  return createComputed(() => {
    const all = players().filter((p) => createBinding(p, "playbackStatus")() !== AstalMpris.PlaybackStatus.STOPPED)
    const p = pickPlayer(all)
    if (!p) return null
    return {
      kind: "player",
      title: createBinding(p, "title")() || p.identity,
      artist: createBinding(p, "artist")() || "",
      cover: createBinding(p, "coverArt")() || null,
      playing: createBinding(p, "playbackStatus").as((s) => s === AstalMpris.PlaybackStatus.PLAYING),
      previous: () => p.previous(),
      toggle: () => p.play_pause(),
      next: () => p.next(),
    }
  })
}

/** `status`: the bar's sound, Bluetooth and Wi-Fi titles */
export function ccMenu(status: Title[]): Menu {
  const menuOf = (id: string) => {
    const opens = status.find((t) => t.id === id)?.opens
    return opens?.kind === "menu" ? opens : null
  }
  const sound = menuOf("sound"), bluetooth = menuOf("bluetooth"), wifi = menuOf("wifi")
  const notifd = AstalNotifd.get_default()
  const now = player()

  const dnd = createBinding(notifd, "dontDisturb")
  const switches: Item[] = [
    { kind: "item", icon: "do_not_disturb_on", text: "Do Not Disturb", toggle: { on: dnd, set: (on) => (notifd.dontDisturb = on) } },
    { kind: "item", icon: "coffee", text: "Keep Awake", toggle: { on: awake, set: (on) => void setCaffeine(on) } },
    { kind: "item", icon: "wb_twilight", text: "Night Light", toggle: { on: nightOn, set: setNight } },
    ...(mic ? [{ kind: "item", icon: "mic_off", text: "Mute Microphone", toggle: { on: createBinding(mic, "mute"), set: (on) => (mic.mute = on) } } as Item] : []),
  ]

  // a bar menu at the side of its row. It is opened and closed as if it hung from its own title
  const beside = (icon: string, text: string, menu: Menu | null, none: string, rows: (r: Row[]) => Row[]): Item => {
    if (!menu) return { kind: "item", icon, text, end: "Unavailable", off: true }
    return {
      kind: "item", icon, text, end: readingOf(menu.rows(), none),
      sub: () => rows(menu.rows()),
      onSub: (open) => (open ? menu.onOpen?.() : menu.onClose?.()),
    }
  }
  const moreWifi = () => openSettings("wifi")

  const rows = (): Row[] => {
    const playing = now.peek()
    return [
      ...(hasBacklight.peek()
        ? [{ kind: "slider", lead: "light_mode", value: brightness.as((n) => n / 100), set: (v) => changeBrightness(v * 100) } as Row]
        : []),
      ...(speaker ? [{ kind: "slider", lead: volumeIcon(speaker), value: createBinding(speaker, "volume"), set: setVolume } as Row] : []),
      beside("speaker", "Output", sound, "None", (r) => {
        const list = besideRows(r, moreWifi, true)
        // the apps go above the last hairline and "Sound Settings…"
        return [...list.slice(0, -2), ...appRows(), ...list.slice(-2)]
      }),
      sep,
      beside("wifi", "Wi-Fi", wifi, "Not Connected", (r) => besideRows(r, moreWifi)),
      beside("bluetooth", "Bluetooth", bluetooth, "On", (r) => besideRows(r, moreWifi)),
      sep,
      ...switches,
      sep,
      ...(playing ? [playing, sep] : []),
      recording.peek()
        ? { kind: "item", icon: "stop_circle", text: "Stop Recording", act: openShot } // it stops while one runs
        : // the layer has to be off the screen, or it is in the capture
          { kind: "item", icon: "screenshot_region", text: "Capture Screen…", key: "Print", act: () => void timeout(LAYER_GONE, openShot) },
      { kind: "item", icon: "settings", text: "Settings…", key: "W ,", act: () => openSettings() },
      { kind: "item", icon: "power_settings_new", text: "Power", sub: () => [LOCK, SLEEP, sep, LOG_OUT, RESTART, SHUT_DOWN] },
    ]
  }

  return {
    kind: "menu",
    width: WIDTH,
    rows,
    watch: (changed) => {
      const stops = [
        ...[sound, bluetooth, wifi].map((m) => m?.watch?.(changed)),
        hasBacklight.subscribe(changed), recording.subscribe(changed), now.subscribe(changed),
        ...(audio ? [createBinding(audio, "streams").subscribe(changed)] : []),
      ]
      return () => stops.forEach((s) => s?.())
    },
    onOpen: () => {
      refreshBrightness()
      // each is a pgrep, and spawning one holds the first frame back
      timeout(MOTION.enter, () => {
        checkNight()
        caffeineOn()
      })
    },
  }
}
