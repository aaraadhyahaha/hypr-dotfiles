import { Accessor, createBinding, createComputed, createState } from "ags"
import type { Gtk } from "ags/gtk4"
import AstalBattery from "gi://AstalBattery?version=0.1"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import AstalWp from "gi://AstalWp?version=0.1"
import Icon from "../../common/Icon"
import { btIcon, volumeIcon, wifiIcon } from "../../common/icons"
import { prefs } from "../../../service/prefs"
import { openSettings } from "../../settings/open"
import type { Item, Menu, MenuHost, Row, Title } from "../menu/types"
import { hasLimit, hasPpd, limitOn, profile, PROFILES, refresh, setPowerProfile, toggleLimit } from "../modules/battery"
import { byName, full, outputIcon, shortNames } from "../quicksettings/audio"
import { battery as level, deviceIcon, listed, toggleDevice, wantScan } from "../quicksettings/bluetooth"
import { listDir, readSys } from "../quicksettings/cc"
import { type AP, attempt, connect, networks, saved } from "../quicksettings/wifi"
import BatteryTitle from "./BatteryTitle"
import { bars, batteryNote, keepOrder, limitText, scrolled } from "./statusModel"

// Sound, Bluetooth, Wi-Fi and battery on the bar, and their menus (bar.status).

const sep: Row = { kind: "sep" }
const settings = (text: string, page: string): Item => ({ kind: "item", text, act: () => openSettings(page) })

// The rows are one computed: bindings made inside it are dropped and remade on each run, and all dropped
// with its last subscriber, so it listens only while the menu is open
function menu(rows: Accessor<Row[]>, more: Partial<Menu> = {}): Menu {
  return { kind: "menu", rows: () => rows.peek(), watch: (changed) => rows.subscribe(changed), ...more }
}
const status = (id: string, icon: Accessor<string> | (() => Gtk.Widget), visible: Accessor<boolean>, opens?: Menu): Title => ({
  id, look: "status", align: "right", visible, opens,
  content: icon instanceof Accessor ? () => Icon({ name: icon }) as Gtk.Widget : icon,
})
// there is no such hardware: the title is on the bar's list all the same, hidden
const missing = (id: string) => status(id, createState("")[0], createState(false)[0])

// ── sound
function sound(): Title {
  const audio = AstalWp.get_default()?.audio
  if (!audio) return missing("sound")
  // AstalWp's stand-in for whichever device is the default, so its bindings follow that
  const speaker = audio.defaultSpeaker
  const speakers = createBinding(audio, "speakers").as(byName)
  const set = (v: number) => {
    speaker.volume = v
    if (speaker.mute && v > 0) speaker.mute = false
  }
  const volume = createBinding(speaker, "volume")

  const rows = createComputed((): Row[] => {
    const out = speakers()
    const all = [...out, ...createBinding(audio, "microphones").as(byName)()]
    for (const e of all) createBinding(e, "description")()
    const names = shortNames(all)
    return [
      { kind: "head", text: "Sound" },
      { kind: "slider", value: volume, set, icons: ["volume_down", "volume_up"] },
      sep,
      { kind: "label", text: "Output" },
      ...out.map((e): Item => ({
        kind: "item", id: String(e.id), text: names.get(e) ?? full(e), icon: outputIcon(e),
        on: createBinding(e, "isDefault")(), act: () => e.set_is_default(true),
      })),
      sep,
      settings("Sound Settings…", "sound"),
    ]
  })
  return {
    ...status("sound", volumeIcon(speaker), createComputed(() => prefs().barSound && speakers().length > 0), menu(rows)),
    onScroll: (dy) => (speaker.volume = scrolled(speaker.volume, dy)),
    onMiddle: () => (speaker.mute = !speaker.mute),
  }
}

// ── Bluetooth
function bluetooth(): Title {
  const bt = AstalBluetooth.get_default()
  const powered = createBinding(bt, "isPowered")
  const seen: string[] = []

  const rows = createComputed((): Row[] => {
    const on = powered()
    const all = createBinding(bt, "devices")()
    for (const d of all) for (const p of ["alias", "connected", "paired"] as const) createBinding(d, p)()
    const devices = keepOrder(seen, listed(all).filter((d) => d.paired || d.connected), (d) => d.address)
    return [
      { kind: "head", text: "Bluetooth", toggle: { on: powered, set: (want) => want !== bt.isPowered && bt.toggle() } },
      sep,
      { kind: "label", text: "Devices" },
      ...(devices.length ? [] : [{ kind: "note", text: "No paired devices" } as Row]),
      ...devices.map((d): Item => {
        const connecting = createBinding(d, "connecting")()
        const charge = level(createBinding(d, "batteryPercentage")())
        return {
          kind: "item", id: d.address, text: d.alias || d.name, icon: deviceIcon(d.icon ?? ""),
          end: connecting ? "Connecting…" : (d.connected && charge) || undefined,
          on: d.connected, off: !on, act: () => toggleDevice(d),
        }
      }),
      sep,
      settings("Bluetooth Settings…", "bluetooth"),
    ]
  })
  // discovery ends with the adapter's power: ask again when that returns
  let unpower: (() => void) | null = null
  const scan = (on: boolean) => void wantScan("cc", on)
  const adapter = createBinding(bt, "adapter")
  return status("bluetooth", btIcon(bt), createComputed(() => prefs().barBluetooth && !!adapter()), menu(rows, {
    onOpen: () => {
      seen.length = 0
      scan(true)
      unpower ??= powered.subscribe(() => scan(true))
    },
    onClose: () => {
      unpower?.()
      unpower = null
      scan(false)
    },
  }))
}

// ── Wi-Fi
function wifi(): Title {
  const dev = AstalNetwork.get_default().wifi
  if (!dev) return missing("wifi")
  const enabled = createBinding(dev, "enabled")
  const seen: string[] = []

  const row = (ap: AP, active: AP | null): Item => {
    const on = ap.ssid === active?.ssid
    const tried = attempt.peek()
    const joining = tried?.ssid === ap.ssid && !tried?.failed
    return {
      kind: "item", id: ap.ssid!, text: ap.ssid!, icon: bars(ap.strength), lock: ap.requiresPassword, on: on && !joining,
      end: joining ? "Connecting…" : undefined,
      act: () => {
        if (on) return
        // the Settings page asks for the password
        if (ap.requiresPassword && !saved(ap)) openSettings("wifi")
        else connect(ap, null, true)
      },
    }
  }
  const rows = createComputed((): Row[] => {
    const on = enabled()
    const aps = createBinding(dev, "accessPoints")()
    const active = createBinding(dev, "activeAccessPoint")()
    for (const ap of aps) createBinding(ap, "strength")()
    attempt() // the row being joined says so
    const all = on ? keepOrder(seen, networks(aps, active), (ap) => ap.ssid!) : []
    const known = all.filter((ap) => ap.ssid === active?.ssid || saved(ap))
    const others = all.filter((ap) => !known.includes(ap))
    const none = !on ? "Wi-Fi is off" : all.length ? "None nearby" : "Searching…"
    return [
      { kind: "head", text: "Wi-Fi", toggle: { on: enabled, set: (want) => (dev.enabled = want) } },
      sep,
      { kind: "label", text: "Known Networks" },
      ...(known.length ? known.map((ap) => row(ap, active)) : [{ kind: "note", text: none } as Row]),
      sep,
      {
        kind: "item", text: "Other Networks", off: !on,
        sub: () => [
          ...others.map((ap) => row(ap, active)),
          ...(others.length ? [sep] : []),
          // a hidden network's name is asked for there too
          { kind: "item", text: "Other…", act: () => openSettings("wifi") },
        ],
      },
      sep,
      settings("Wi-Fi Settings…", "wifi"),
    ]
  })
  return status("wifi", wifiIcon(dev), createState(true)[0], menu(rows, {
    onOpen: () => {
      seen.length = 0
      if (dev.enabled) dev.scan()
    },
  }))
}

// ── battery
// modules/battery.ts keeps UPower's own figure to itself; the kernel's reads 100 when nothing stops the charge
const readLimit = () => {
  const dir = "/sys/class/power_supply"
  for (const d of listDir(dir)) {
    const end = Number(readSys(`${dir}/${d}/charge_control_end_threshold`))
    if (end > 0) return end
  }
  return 0
}

function battery(): Title {
  const bat = AstalBattery.get_default()
  const pct = createBinding(bat, "percentage")
  const state = createBinding(bat, "state")
  const charging = createBinding(bat, "charging")
  const toEmpty = createBinding(bat, "timeToEmpty")
  const toFull = createBinding(bat, "timeToFull")
  let end = 0

  const note = createComputed(() =>
    batteryNote({
      charging: charging(),
      full: state() === AstalBattery.State.FULLY_CHARGED,
      discharging: state() === AstalBattery.State.DISCHARGING,
      toEmpty: toEmpty(),
      toFull: toFull(),
    }),
  )
  const rows = createComputed((): Row[] => {
    const mode = profile(), limited = limitOn()
    return [
      { kind: "head", text: "Battery", note: pct.as((p) => `${Math.round(p * 100)}%`) },
      { kind: "note", text: note },
      sep,
      { kind: "label", text: "Power Mode" },
      ...PROFILES.map((p): Item => ({
        kind: "item", text: p.label, icon: p.icon, on: mode === p.id, off: !hasPpd || !mode, act: () => setPowerProfile(p.id),
      })),
      sep,
      { kind: "item", id: "limit", text: limitText(end), on: limited, off: !hasLimit, act: toggleLimit },
      sep,
      settings("Battery Settings…", "power"),
    ]
  })
  return status("battery", () => BatteryTitle({ bat }) as Gtk.Widget, createBinding(bat, "isPresent"), menu(rows, {
    onOpen: () => {
      const now = readLimit()
      if (now < 100 || !end) end = now // switched off, it stays the one it was
      refresh()
    },
  }))
}

/** sound, Bluetooth, Wi-Fi, battery */
export const statusTitles = (_host: MenuHost): Title[] => [sound(), bluetooth(), wifi(), battery()]
