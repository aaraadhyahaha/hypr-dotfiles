import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { Gtk } from "ags/gtk4"
import { createBinding, createComputed, createState } from "ags"
import { execAsync } from "ags/process"
import AstalBattery from "gi://AstalBattery?version=0.1"
import { batteryIcon } from "../../common/icons"
import { Capsule, Gauge, ModulePopover, Ring, Segments, cells, onClass } from "../../common/modules"
import { GAP } from "../quicksettings/cc"
import { batteryStatus, health, watts } from "./batteryModel"

export const PROFILES = [
  { id: "power-saver", icon: "eco", label: "Saver" },
  { id: "balanced", icon: "balance", label: "Balanced" },
  { id: "performance", icon: "bolt", label: "Performance" },
]

const LOW = 0.2

// powerprofilesctl has no events we listen to: read at startup and on open; hidden when it isn't installed
export const hasPpd = GLib.find_program_in_path("powerprofilesctl") !== null
export const [profile, setProfile] = createState("")

export function setPowerProfile(id: string) {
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

export const [limitOn, setLimitOn] = createState(false)
const [limitEnd, setLimitEnd] = createState(0)
const [wear, setWear] = createState({ health: 0, cycles: 0 })
const [rate, setRate] = createState("")
export const hasLimit = prop("ChargeThresholdSupported", false)

const sync = () => {
  setLimitOn(prop("ChargeThresholdEnabled", false))
  setLimitEnd(prop("ChargeEndThreshold", 0))
  setWear({ health: health(prop("Capacity", 0)), cycles: prop("ChargeCycles", 0) })
  setRate(watts(prop("EnergyRate", 0)))
}
battery?.connect("g-properties-changed", sync)
sync()

export const toggleLimit = () =>
  battery?.call("EnableChargeThreshold", new GLib.Variant("(b)", [!limitOn.get()]), Gio.DBusCallFlags.NONE, -1, null, (p, res) => {
    try {
      p!.call_finish(res)
    } catch (e) {
      console.error(e)
    }
    sync()
  })

// called at startup and when the popover opens
export function refresh() {
  if (hasPpd)
    execAsync(["powerprofilesctl", "get"])
      .then((o) => setProfile(o.trim()))
      .catch(() => setProfile(""))
}
// the profile row is hidden until the first read: have it ready before the first open
refresh()

// battery popover (Battery.tsx): charge and time left, its ring marking the charge limit · power
// profile · charge limit and health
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
  const low = createComputed(() => pct() <= LOW && !charging())
  // everything the ring draws: the charge and the limit's dot
  const drawn = createComputed(() => [pct(), limitOn(), limitEnd()])

  return (
    <ModulePopover class="batt" height={420} onVisible={(v) => v && refresh()}>
      <box class="cc-mod cc-card" heightRequest={cells(2)}>
        <box orientation={Gtk.Orientation.VERTICAL} hexpand>
          <label class="cc-title" xalign={0} label="Battery" />
          <label class="cc-big" xalign={0} label={pct.as((p) => `${Math.round(p * 100)}%`)} />
          <label class="cc-sub" xalign={0} label={status} />
          <label class="cc-sub" xalign={0} vexpand valign={Gtk.Align.END} label={rate} />
        </box>
        <overlay valign={Gtk.Align.CENTER} $={onClass(low, "cc-alert")}>
          <Ring
            size={122}
            line={7}
            frac={() => bat.percentage}
            on={drawn}
            mark={() => (limitOn.get() ? limitEnd.get() / 100 : null)}
          />
          <label
            $type="overlay"
            class="icon fill batt-glyph"
            halign={Gtk.Align.CENTER}
            valign={Gtk.Align.CENTER}
            label={createComputed(() => (charging() ? "bolt" : batteryIcon(pct(), false)))}
          />
        </overlay>
      </box>
      <box visible={hasPpd && profile.as(Boolean)}>
        <Segments items={PROFILES} value={profile} width={4} onPick={setPowerProfile} />
      </box>
      <box spacing={GAP} homogeneous visible={createComputed(() => hasLimit || wear().health > 0)}>
        <Capsule
          icon="battery_5_bar"
          title="Charge Limit"
          sub={createComputed(() => (limitOn() ? `Stops at ${limitEnd()}%` : "Off"))}
          on={limitOn}
          visible={hasLimit}
          onToggle={toggleLimit}
        />
        <Gauge
          icon="check"
          title={wear.as((w) => `Health ${Math.round(w.health * 100)}%`)}
          sub={wear.as((w) => (w.cycles > 0 ? `${w.cycles} cycles` : "Of original"))}
          frac={() => wear.get().health}
          on={wear}
          visible={wear.as((w) => w.health > 0)}
        />
      </box>
    </ModulePopover>
  )
}
