import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { createState } from "ags"
import { execAsync } from "ags/process"

export const PROFILES = [
  { id: "power-saver", icon: "eco", label: "Saver" },
  { id: "balanced", icon: "balance", label: "Balanced" },
  { id: "performance", icon: "bolt", label: "Performance" },
]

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
const prop = <T>(name: string, fallback: T): T => (battery?.get_cached_property(name)?.unpack() as T) ?? fallback

export const [limitOn, setLimitOn] = createState(false)
export const hasLimit = prop("ChargeThresholdSupported", false)

const sync = () => {
  setLimitOn(prop("ChargeThresholdEnabled", false))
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

// called at startup and when the battery menu opens
export function refresh() {
  if (hasPpd)
    execAsync(["powerprofilesctl", "get"])
      .then((o) => setProfile(o.trim()))
      .catch(() => setProfile(""))
}
// the profile row is hidden until the first read: have it ready before the first open
refresh()
