import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { Gtk } from "ags/gtk4"
import { createBinding, createComputed, createState, onCleanup } from "ags"
import { execAsync } from "ags/process"
import AstalBattery from "gi://AstalBattery?version=0.1"
import { bloomPills, bloomSwitchRow, setTone, type Tone } from "../../common/bloom"
import { tankHeight } from "../../common/bloomModel"
import { batteryStatus, health, watts } from "./batteryModel"

const PROFILES: { id: string; icon: string; label: string; tone: Tone }[] = [
  { id: "power-saver", icon: "eco", label: "Saver", tone: "green" },
  { id: "balanced", icon: "balance", label: "Balanced", tone: "blue" },
  { id: "performance", icon: "bolt", label: "Performance", tone: "coral" },
]

const TANK = 170

// powerprofilesctl has no events we listen to: read on open; hidden when it isn't installed
const hasPpd = GLib.find_program_in_path("powerprofilesctl") !== null
const [profile, setProfile] = createState("")

function setPowerProfile(id: string) {
  setProfile(id)
  execAsync(["powerprofilesctl", "set", id]).catch(() => refresh())
}

// The real battery's UPower object: AstalBattery's default is the DisplayDevice, which has no
// health, cycles or charge limit. UPower's polkit rule lets the active session toggle the limit.
const UPOWER = "org.freedesktop.UPower"
const BATTERY = 2 // UP_DEVICE_KIND_BATTERY

function findBattery(): Gio.DBusProxy | null {
  try {
    const bus = Gio.bus_get_sync(Gio.BusType.SYSTEM, null)
    const [paths] = bus
      .call_sync(UPOWER, "/org/freedesktop/UPower", UPOWER, "EnumerateDevices", null, null, Gio.DBusCallFlags.NONE, -1, null)
      .deepUnpack() as [string[]]
    for (const path of paths) {
      const p = Gio.DBusProxy.new_sync(bus, Gio.DBusProxyFlags.NONE, null, UPOWER, path, `${UPOWER}.Device`, null)
      if (p.get_cached_property("PowerSupply")?.unpack() && p.get_cached_property("Type")?.unpack() === BATTERY)
        return p
    }
  } catch (e) {
    console.error(e)
  }
  return null
}

const battery = findBattery()
const prop = <T,>(name: string, fallback: T): T => (battery?.get_cached_property(name)?.unpack() as T) ?? fallback

const [limitOn, setLimitOn] = createState(false)
const [limitEnd, setLimitEnd] = createState(0)
const [healthText, setHealthText] = createState("")
const [rate, setRate] = createState("")
const hasLimit = prop("ChargeThresholdSupported", false)

const sync = () => {
  setLimitOn(prop("ChargeThresholdEnabled", false))
  setLimitEnd(prop("ChargeEndThreshold", 0))
  setHealthText(health(prop("Capacity", 0), prop("ChargeCycles", 0)))
  setRate(watts(prop("EnergyRate", 0)))
}
battery?.connect("g-properties-changed", sync)
sync()

const toggleLimit = () =>
  battery?.call("EnableChargeThreshold", new GLib.Variant("(b)", [!limitOn.get()]), Gio.DBusCallFlags.NONE, -1, null, (p, res) => {
    try {
      p!.call_finish(res)
    } catch (e) {
      console.error(e)
    }
    sync()
  })

// called when the popover opens
export function refresh() {
  if (hasPpd)
    execAsync(["powerprofilesctl", "get"])
      .then((o) => setProfile(o.trim()))
      .catch(() => setProfile(""))
}

// battery popover (Battery.tsx): charge tank with % and time left · power profile · charge limit · health
export default function BatteryPanel() {
  const bat = AstalBattery.get_default()
  const pct = createBinding(bat, "percentage")
  const state = createBinding(bat, "state")
  const charging = createBinding(bat, "charging")
  const toEmpty = createBinding(bat, "timeToEmpty")
  const toFull = createBinding(bat, "timeToFull")
  const status = createComputed(() =>
    batteryStatus({
      charging: charging(),
      full: state() === AstalBattery.State.FULLY_CHARGED,
      discharging: state() === AstalBattery.State.DISCHARGING,
      toEmpty: toEmpty(),
      toFull: toFull(),
    }),
  )

  const tone = createComputed((): Tone => {
    const p = profile()
    if (pct() <= 0.2) return "coral"
    return PROFILES.find((x) => x.id === p)?.tone ?? "blue"
  })

  return (
    <box
      class="bloom batt"
      orientation={Gtk.Orientation.VERTICAL}
      spacing={8}
      widthRequest={300}
      $={(self) => {
        setTone(self, tone.get())
        onCleanup(tone.subscribe(() => setTone(self, tone.get())))
      }}
    >
      <overlay class="batt-tank" overflow={Gtk.Overflow.HIDDEN}>
        <box heightRequest={TANK} />
        <box $type="overlay" class="batt-fill" valign={Gtk.Align.END} heightRequest={pct.as((p) => tankHeight(p * 100, TANK))} />
        <box
          $type="overlay"
          class="batt-limit"
          valign={Gtk.Align.START}
          visible={limitOn}
          marginTop={limitEnd.as((n) => TANK - tankHeight(n, TANK))}
        />
        <label
          $type="overlay"
          class={pct.as((p) => (p >= 0.92 ? "batt-limit-text covered" : "batt-limit-text"))}
          halign={Gtk.Align.END}
          valign={Gtk.Align.START}
          visible={limitOn}
          label={limitEnd.as((n) => `charging stops at ${n}%`)}
        />
        <box
          $type="overlay"
          class={pct.as((p) => (p < 0.55 ? "batt-read low" : "batt-read"))}
          orientation={Gtk.Orientation.VERTICAL}
          halign={Gtk.Align.START}
          valign={Gtk.Align.END}
        >
          <label class="batt-pct" xalign={0} label={pct.as((p) => `${Math.round(p * 100)}%`)} />
          <label class="batt-status" xalign={0} label={status} />
        </box>
      </overlay>

      <box visible={hasPpd && profile.as(Boolean)}>
        {bloomPills({
          items: PROFILES.map((p) => ({ value: p.id, text: p.label, icon: p.icon, tone: p.tone })),
          value: profile,
          onPick: setPowerProfile,
        })}
      </box>

      <box visible={hasLimit}>
        {bloomSwitchRow({ text: limitEnd.as((n) => `Limit charge to ${n}%`), on: limitOn, onToggle: toggleLimit })}
      </box>

      <box class="batt-foot bloom-bare bloom-muted" visible={createComputed(() => healthText() !== "" || rate() !== "")}>
        <label hexpand xalign={0} label={healthText} />
        <label label={rate} />
      </box>
    </box>
  )
}
