import GLib from "gi://GLib"
import AstalWp from "gi://AstalWp?version=0.1"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import AstalNotifd from "gi://AstalNotifd?version=0.1"
import AstalMpris from "gi://AstalMpris"
import { timeout } from "ags/time"
import { parseAction, type DockOp, type Intent, type ToggleTarget } from "./actionsModel"
import { type Item } from "./model"
import { pickPlayer } from "../media/model"
import { LAYER_GONE } from "../common/motion"
import { pomodoro } from "../../service/pomodoro"
import { prefs } from "../../service/prefs"
import { reduceMotion, toggleReduceMotion } from "../../service/animations"
import { timers, addTimer, cancelTimer } from "../../service/timer"
import { fmtSpan, fmtLeft, fmtClock } from "../../service/timerModel"
import { recording, toggleRecording } from "../../service/recorder"
import { themeMode, setTheme } from "../bar/quicksettings/theme"
import { nightOn, setNight, checkNight, planeOn, setPlane, checkPlane, grayOn, setGray, checkGray } from "../bar/quicksettings/cc"
import { readBrightness, setBrightness } from "../bar/quicksettings/brightness"
import { caffeineOn, setCaffeine } from "../../service/caffeine"
import { POWER, runPower } from "../../service/power"
import { ARM_HOLD, pressPower, type Armed } from "../../service/powerModel"
import { showBrightness } from "../osd/Osd"
import { toggleWallpapers } from "../wallpapers/Wallpapers"
import { config, update } from "../dock/store.ts"
import { visibilityRequest } from "../dock/visibility.ts"
import { toggleShotMenu } from "../screenshot/ShotMenu"
import { screenshotRegion } from "../screenshot/Screenshot"

// Launcher quick actions: each parsed intent (actionsModel.ts) becomes result rows that
// call the same helpers the bar and Control Center use. Rows name the outcome before
// Enter ("Set volume to 30%", "ends 14:32"); a missing tool or device hides the row.

const has = (bin: string) => GLib.find_program_in_path(bin) !== null
const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(n)))
const onOff = (on: boolean) => (on ? "on" : "off")

// state only readable by shelling out, refreshed each time the launcher opens so rows
// can be built synchronously; null = no backlight, undefined = not read yet
let brightness: number | null | undefined
let awake: boolean | undefined

export function refreshActions() {
  readBrightness().then((n) => (brightness = n))
  if (has("hypridle")) caffeineOn().then((a) => (awake = a))
  checkNight()
  checkPlane()
  checkGray()
}

// the launcher hides first; wait out its fade so it isn't in the capture
const afterHide = (fn: () => void) => timeout(LAYER_GONE, fn)

function toggleItem(label: string, symbol: string, cur: boolean | undefined, want: boolean | undefined, set: (on: boolean) => unknown): Item {
  // state unknown: `set` reads it itself and flips it (its argument is ignored)
  if (cur === undefined && want === undefined) {
    return { name: `Toggle ${label}`, symbol, hint: "Toggle", launch: () => set(true) }
  }
  const next = want ?? !cur
  return {
    name: `Turn ${label} ${onOff(next)}`,
    description: cur === undefined ? null : cur === next ? `Already ${onOff(cur)}` : `${label} is ${onOff(cur!)}`,
    symbol,
    hint: `Turn ${onOff(next)}`,
    launch: () => set(next),
  }
}

function toggleItems(target: ToggleTarget, want?: boolean): Item[] {
  switch (target) {
    case "wifi": {
      const wifi = AstalNetwork.get_default().wifi
      if (!wifi) return []
      return [toggleItem("Wi-Fi", "wifi", wifi.enabled, want, (on) => (wifi.enabled = on))]
    }
    case "bt": {
      const bt = AstalBluetooth.get_default()
      const adapter = bt.adapter
      if (!adapter) return []
      return [toggleItem("Bluetooth", "bluetooth", bt.isPowered, want, (on) => (adapter.powered = on))]
    }
    case "dnd": {
      const notifd = AstalNotifd.get_default()
      return [toggleItem("Do Not Disturb", "do_not_disturb_on", notifd.dontDisturb, want, (on) => (notifd.dontDisturb = on))]
    }
    case "nightlight": {
      if (!has("hyprsunset")) return []
      const it = toggleItem("Night Light", "wb_twilight", nightOn.get(), want, setNight)
      if (!nightOn.get()) it.description = `Warm the screen to ${prefs.get().nightK} K`
      return [it]
    }
    case "airplane":
      if (!has("rfkill")) return []
      return [toggleItem("Airplane mode", "flight", planeOn.get(), want, setPlane)]
    case "caffeine": {
      if (!has("hypridle")) return []
      // with no explicit on/off and an unknown state, read it at Enter time
      const set = want === undefined && awake === undefined ? () => caffeineOn().then((a) => setCaffeine(!a)) : setCaffeine
      const it = toggleItem("Caffeine", "coffee", awake, want, set)
      if (!awake) it.description = "Keep the screen awake"
      return [it]
    }
  }
}

function volumeItems(value: number, relative: boolean): Item[] {
  const speaker = AstalWp.get_default()?.audio.defaultSpeaker
  if (!speaker) return []
  const now = clamp(speaker.volume * 100)
  const target = clamp(relative ? now + value : value)
  return [{
    name: relative ? `Volume ${value >= 0 ? "up" : "down"} to ${target}%` : `Set volume to ${target}%`,
    description: `Now ${now}%${speaker.mute ? " · muted" : ""}`,
    symbol: target === 0 ? "volume_off" : target < 40 ? "volume_down" : "volume_up",
    level: target / 100,
    hint: "Set",
    launch: () => {
      speaker.volume = target / 100
      if (speaker.mute && target > 0) speaker.mute = false
    },
  }]
}

function brightnessItems(value: number, relative: boolean): Item[] {
  if (brightness === null) return []
  const known = brightness !== undefined
  const target = known ? Math.max(1, clamp(relative ? brightness! + value : value)) : value
  const set = (pct: number) => setBrightness(pct).then(() => showBrightness())
  return [{
    name: relative && !known
      ? `Brightness ${value >= 0 ? "up" : "down"} ${Math.abs(value)}%`
      : `${relative ? `Brightness ${value >= 0 ? "up" : "down"} to` : "Set brightness to"} ${target}%`,
    description: known ? `Now ${brightness}%` : null,
    symbol: "light_mode",
    level: known || !relative ? target / 100 : undefined,
    hint: "Set",
    // a relative change re-reads the level so a stale cache can't overshoot
    launch: () =>
      relative
        ? readBrightness().then((n) => { if (n !== null) set(Math.max(1, clamp(n + value))) })
        : set(target),
  }]
}

function muteItems(target: "speaker" | "mic", want?: boolean): Item[] {
  const audio = AstalWp.get_default()?.audio
  const ep = target === "speaker" ? audio?.defaultSpeaker : audio?.defaultMicrophone
  if (!ep) return []
  const muted = ep.mute
  const next = want ?? !muted
  const what = target === "speaker" ? "sound" : "microphone"
  return [{
    name: `${next ? "Mute" : "Unmute"} ${what}`,
    description: muted === next ? `Already ${next ? "muted" : "unmuted"}` : target === "speaker" ? `Volume ${clamp(ep.volume * 100)}%` : null,
    symbol: target === "speaker" ? (next ? "volume_off" : "volume_up") : next ? "mic_off" : "mic",
    hint: next ? "Mute" : "Unmute",
    launch: () => (ep.mute = next),
  }]
}

function themeItems(mode: "dark" | "light"): Item[] {
  // anything but "light" counts as dark, as theme-apply.sh does
  const cur = themeMode.get() === "light" ? "light" : "dark"
  return [{
    name: `${mode === "dark" ? "Dark" : "Light"} theme`,
    description: cur === mode ? "Already on · Enter re-applies it" : `Switch from ${cur}`,
    symbol: mode === "dark" ? "dark_mode" : "light_mode",
    hint: "Apply",
    launch: () => setTheme(mode),
  }]
}

const POWER_DESC: Record<keyof typeof POWER, string> = {
  lock: "Lock the screen",
  suspend: "Sleep now",
  logout: "End the Hyprland session",
  reboot: "Restart the computer",
  shutdown: "Power off the computer",
}

// what closes your apps asks for a second Enter, as on the power page. Kept here, not on the item: a late
// result makes the rows anew
let armed: Armed = null

function powerItem(op: keyof typeof POWER, rest: Partial<Item>): Item {
  const p = POWER[op]
  const it: Item = { name: p.text, symbol: p.icon, risky: p.risky, launch: () => runPower(op), ...rest }
  if (!p.risky) return it
  const { hint, side } = it
  it.live = () => {
    const waits = armed?.op === op && Date.now() - armed.at <= ARM_HOLD
    it.hint = waits ? "Confirm" : hint
    it.side = waits ? `Press again to ${p.text.toLowerCase()}` : side
  }
  it.confirm = () => {
    const r = pressPower(op, armed, Date.now())
    armed = r.armed
    it.live!()
    return r.run
  }
  it.live()
  return it
}

const powerItems = (op: keyof typeof POWER): Item[] =>
  [powerItem(op, { description: POWER_DESC[op], hint: POWER[op].text })]

const MEDIA = {
  play: { name: "Play", symbol: "play_arrow", can: (p: AstalMpris.Player) => p.canPlay, run: (p: AstalMpris.Player) => p.play() },
  pause: { name: "Pause", symbol: "pause", can: (p: AstalMpris.Player) => p.canPause, run: (p: AstalMpris.Player) => p.pause() },
  next: { name: "Next track", symbol: "skip_next", can: (p: AstalMpris.Player) => p.canGoNext, run: (p: AstalMpris.Player) => p.next() },
  prev: { name: "Previous track", symbol: "skip_previous", can: (p: AstalMpris.Player) => p.canGoPrevious, run: (p: AstalMpris.Player) => p.previous() },
}

function mediaItems(op: keyof typeof MEDIA): Item[] {
  const player = pickPlayer(AstalMpris.get_default().players)
  const m = MEDIA[op]
  if (!player || !m.can(player)) return []
  const track = [player.title, player.artist].filter(Boolean).join(" — ")
  return [{
    name: m.name,
    description: track ? `${player.identity} · ${track}` : player.identity,
    symbol: m.symbol,
    hint: m.name,
    launch: () => m.run(player),
  }]
}

// the same calls as `ags request dock show|hide` and `config set`
function dockItems(intent: Extract<Intent, { kind: "dock" }>): Item[] {
  const c = config.get()
  if (!c.enabled) return []
  if (intent.op === "magnify") {
    const on = intent.state
    return [{
      name: `Turn Dock magnification ${onOff(on)}`,
      description: c.magnify === on ? `Already ${onOff(on)}` : `Magnification is ${onOff(c.magnify)}`,
      symbol: "search",
      hint: `Turn ${onOff(on)}`,
      launch: () => update({ magnify: on }),
    }]
  }
  if (intent.op === "show" || intent.op === "hide") {
    const op: DockOp = intent.op
    return [{
      name: op === "show" ? "Show the Dock" : "Hide the Dock",
      description:
        op === "show" ? "Stays up until you hide it" : c.mode === "always" ? "Switches it to autohide" : "Until you reach for its edge",
      symbol: "visibility",
      hint: op === "show" ? "Show" : "Hide",
      launch: () => visibilityRequest(op),
    }]
  }
  const side = intent.op
  return [{
    name: `Move the Dock to the ${side}`,
    description: c.position === side ? "Already there" : `Now at the ${c.position}`,
    symbol: "desktop_windows",
    hint: "Move",
    launch: () => update({ position: side }),
  }]
}

function timerItems(): Item[] {
  const list = timers.get()
  if (!list.length) {
    return [{ name: "No timers running", description: "Start one with “timer 10m tea”", symbol: "timer_off" }]
  }
  const now = Date.now()
  return list.map((t) => ({
    name: t.label ? `${t.label} · ${fmtSpan(t.secs)}` : `${fmtSpan(t.secs)} timer`,
    description: `${fmtLeft((t.endWall - now) / 1000)} left · ends ${fmtClock(t.endWall)}`,
    symbol: "timer",
    hint: "Cancel",
    launch: () => cancelTimer(t.id),
  }))
}

const PHASE = { focus: "Focus", short: "Short break", long: "Long break" }

function pomoItems(op: "start" | "pause" | "toggle", mins?: number, task?: string): Item[] {
  const s = pomodoro.state
  const left = `${fmtLeft(s.remaining)} left`
  const phase = PHASE[s.phase]

  if (op === "start" && mins) {
    const ends = fmtClock(Date.now() + mins * 60_000)
    return [{
      name: `Focus for ${fmtSpan(mins * 60)}`,
      description: [task, `ends ${ends}`, s.running && `replaces the running ${phase.toLowerCase()}`].filter(Boolean).join(" · "),
      symbol: "timer_play",
      hint: "Start",
      launch: () => pomodoro.startFocus(mins, task),
    }]
  }
  if (op === "pause" || (op === "toggle" && s.running)) {
    if (!s.running) return [{ name: "Pomodoro isn't running", description: `${phase} · ${left}`, symbol: "timer_pause" }]
    return [{ name: `Pause ${phase.toLowerCase()}`, description: [s.task, left].filter(Boolean).join(" · "), symbol: "pause", hint: "Pause", launch: () => pomodoro.pause() }]
  }
  // "focus" (start) or "pomo" (toggle) while stopped
  if (op === "start" && s.running) {
    return [{ name: `${phase} running`, description: [s.task, left].filter(Boolean).join(" · "), symbol: "timer" }]
  }
  const fresh = s.remaining === s.total
  if (op === "start" && s.phase !== "focus") {
    return [{ name: "Start focus", description: `${fmtSpan(pomodoro.settings.focus * 60)} · skips the ${phase.toLowerCase()}`, symbol: "play_arrow", hint: "Start", launch: () => pomodoro.startFocus() }]
  }
  return [{
    name: `${fresh ? "Start" : "Resume"} ${phase.toLowerCase()}`,
    description: [s.task, fresh ? fmtSpan(s.total) : left].filter(Boolean).join(" · "),
    symbol: "play_arrow",
    hint: fresh ? "Start" : "Resume",
    launch: () => pomodoro.start(),
  }]
}

// ---- the list: every action by name, showing its state ----

const flip = (name: string, symbol: string, on: boolean, also: string[], set: (on: boolean) => unknown): Item => {
  const it: Item = { key: `action:${name}`, name, symbol, also, on, stay: true, hint: on ? "Turn off" : "Turn on" }
  it.launch = () => {
    it.on = !it.on
    it.hint = it.on ? "Turn off" : "Turn on"
    set(it.on)
  }
  return it
}

const level = (name: string, symbol: string, also: string[], at: number, min: number, set: (pct: number) => unknown): Item => {
  const it: Item = { key: `action:${name}`, name, symbol, also, level: at / 100 }
  it.adjust = (steps) => {
    const pct = Math.max(min, clamp(it.level! * 100 + steps * 5))
    it.level = pct / 100
    set(pct)
  }
  return it
}

const run = (name: string, symbol: string, also: string[], launch: () => unknown, rest: Partial<Item> = {}): Item =>
  ({ key: `action:${name}`, name, symbol, also, hint: "Run", launch, ...rest })

// made anew for each search, so every row shows the state of the moment
export function liveActions(): Item[] {
  const out: (Item | false | null | undefined)[] = []
  const speaker = AstalWp.get_default()?.audio.defaultSpeaker
  const wifi = AstalNetwork.get_default().wifi
  const bt = AstalBluetooth.get_default()
  const notifd = AstalNotifd.get_default()
  const pomo = pomodoro.state
  const rec = recording.get()

  out.push(
    speaker && level("Volume", speaker.mute ? "volume_off" : "volume_up", ["sound", "audio"], clamp(speaker.volume * 100), 0, (pct) => {
      speaker.volume = pct / 100
      if (speaker.mute && pct > 0) speaker.mute = false
    }),
    typeof brightness === "number" && level("Brightness", "light_mode", ["display", "backlight", "screen"], brightness, 1, (pct) => {
      brightness = pct
      setBrightness(pct)
    }),
    ...timers.get().map((t): Item => {
      const it = run(t.label ? `${t.label} timer` : `${fmtSpan(t.secs)} timer`, "timer", ["timer", "timers", "countdown"], () => cancelTimer(t.id), { hint: "Cancel" })
      it.key = `timer:${t.id}`
      it.live = () => (it.side = fmtLeft((t.endWall - Date.now()) / 1000))
      it.live()
      return it
    }),
    flip("Do Not Disturb", "do_not_disturb_on", notifd.dontDisturb, ["dnd", "notifications", "silence"], (on) => (notifd.dontDisturb = on)),
    flip("Dark theme", "contrast", themeMode.get() !== "light", ["dark", "light theme", "appearance"], (on) => setTheme(on ? "dark" : "light")),
    has("hyprsunset") && flip("Night Light", "wb_twilight", nightOn.get(), ["nightlight", "warm"], setNight),
    flip("Greyscale", "filter_b_and_w", grayOn.get(), ["grayscale", "grey", "gray", "black and white"], setGray),
    flip("Animations", "speed", !reduceMotion.get(), ["motion", "reduce motion"], toggleReduceMotion),
    wifi && flip("Wi-Fi", "wifi", wifi.enabled, ["wifi", "wireless", "network"], (on) => (wifi.enabled = on)),
    bt.adapter && flip("Bluetooth", "bluetooth", bt.isPowered, ["bt"], (on) => (bt.adapter!.powered = on)),
    has("rfkill") && flip("Airplane mode", "flight", planeOn.get(), ["airplane"], setPlane),
    has("hypridle") && awake !== undefined && flip("Keep awake", "coffee", awake, ["caffeine", "idle"], (on) => {
      awake = on
      setCaffeine(on)
    }),
    run("Screenshot", "screenshot_region", ["capture"], () => toggleShotMenu(), { alt: () => afterHide(screenshotRegion), altHint: "Capture a region" }),
    has("wf-recorder") && run(rec ? "Stop recording" : "Record screen", rec ? "stop_circle" : "radio_button_checked", ["record", "recording"],
      () => (rec ? toggleRecording() : afterHide(toggleRecording))),
    pomo.running
      ? run(`Pause ${PHASE[pomo.phase].toLowerCase()}`, "pause", ["pomo", "pomodoro", "focus"], () => pomodoro.pause(), { side: fmtLeft(pomo.remaining) })
      : run("Start focus", "target", ["pomo", "pomodoro", "focus"], () => pomodoro.startFocus(), { side: `${pomodoro.settings.focus} min` }),
    run("Wallpapers", "wallpaper", ["background"], () => toggleWallpapers()),
    ...(["lock", "suspend", "logout", "reboot", "shutdown"] as const).map((op) =>
      powerItem(op, { key: `action:${POWER[op].text}`, also: POWER_WORDS[op], hint: "Run" })),
  )
  return out.filter((i): i is Item => !!i)
}
const POWER_WORDS = { lock: [], suspend: ["sleep"], logout: ["logout", "log off"], reboot: ["reboot"], shutdown: ["shutdown", "poweroff", "power off"] }

// rows for what was typed with a value ("vol 30", "timer 10m tea", "wifi off") or that the list
// doesn't have ("mute", "next"); the plain names are the list's own
export function typedActions(q: string): Item[] {
  const intent = parseAction(q)
  if (!intent) return []
  switch (intent.kind) {
    case "toggle":
      return intent.state === undefined ? [] : actionItems(intent)
    case "timers":
      return timers.get().length ? [] : timerItems()
    case "theme":
      return intent.mode === "dark" ? [] : themeItems("light")
    case "pomo":
      return intent.mins ? actionItems(intent) : []
    case "power":
    case "screenshot":
    case "record":
      return []
    default:
      return actionItems(intent)
  }
}

export function actionItems(intent: Intent): Item[] {
  switch (intent.kind) {
    case "timer": {
      const ends = fmtClock(Date.now() + intent.secs * 1000)
      return [{
        name: `Start ${fmtSpan(intent.secs)} timer${intent.label ? ` · ${intent.label}` : ""}`,
        description: `ends ${ends}`,
        symbol: "timer",
        hint: "Start",
        launch: () => addTimer(intent.secs, intent.label),
      }]
    }
    case "timers":
      return timerItems()
    case "volume":
      return volumeItems(intent.value, intent.relative)
    case "brightness":
      return brightnessItems(intent.value, intent.relative)
    case "mute":
      return muteItems(intent.target, intent.state)
    case "toggle":
      return toggleItems(intent.target, intent.state)
    case "theme":
      return themeItems(intent.mode)
    case "power":
      return powerItems(intent.op)
    case "media":
      return mediaItems(intent.op)
    case "dock":
      return dockItems(intent)
    case "screenshot":
      return [{
        name: "Screenshot",
        description: "Area, window or screen",
        symbol: "screenshot_region",
        hint: "Open",
        altHint: "Capture a region",
        launch: () => toggleShotMenu(),
        alt: () => afterHide(screenshotRegion),
      }]
    case "record": {
      if (!has("wf-recorder")) return []
      const on = recording.get()
      return [{
        name: on ? "Stop recording" : "Record screen",
        description: on ? "Saves to ~/Videos/Recordings" : "Whole screen, no audio",
        symbol: on ? "stop_circle" : "radio_button_checked",
        hint: on ? "Stop" : "Record",
        launch: () => (on ? toggleRecording() : afterHide(toggleRecording)),
      }]
    }
    case "pomo":
      return pomoItems(intent.op, intent.mins, intent.task)
  }
}
