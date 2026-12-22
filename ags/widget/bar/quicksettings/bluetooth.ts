import Gio from "gi://Gio"
import GLib from "gi://GLib"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"

// Bluetooth helpers shared by the Control Center panel and the Settings page

type Device = AstalBluetooth.Device

// BlueZ's freedesktop icon names → Material Symbols
export function deviceIcon(icon: string) {
  if (/headset|headphone/.test(icon)) return "headphones"
  if (/keyboard/.test(icon)) return "keyboard"
  if (/mouse|tablet/.test(icon)) return "mouse"
  if (/phone/.test(icon)) return "smartphone"
  if (/audio|speaker/.test(icon)) return "speaker"
  if (/computer/.test(icon)) return "computer"
  if (/gaming/.test(icon)) return "sports_esports"
  return "bluetooth"
}

// unnamed devices report their address as the alias
export const named = (d: Device) => {
  const n = d.alias || d.name
  return !!n && n.replace(/[-:]/g, "") !== d.address.replace(/:/g, "")
}

// astal reports 0..1, or a negative value when the device doesn't say
export const battery = (b: number) => (b < 0 ? "" : `${Math.round(b <= 1 ? b * 100 : b)}%`)

export const state = (connecting: boolean, connected: boolean, paired: boolean) =>
  connecting ? "Connecting…" : connected ? "Connected" : paired ? "Paired" : "Available"

// connected, then paired, then whatever discovery turns up (named ones only)
export function listed(devices: Device[]) {
  const rank = (d: Device) => (d.connected ? 0 : d.paired ? 1 : 2)
  return devices
    .filter(named)
    .sort((a, b) => rank(a) - rank(b) || (a.alias || a.name).localeCompare(b.alias || b.name))
}

export function toggleDevice(d: Device) {
  const fail = (e: unknown) => console.error(`bluetooth: ${e}`)
  if (d.connected) return void d.disconnect_device().catch(fail)
  try {
    if (!d.paired) d.pair()
    // with no agent running, bluez rejects A2DP/HFP from untrusted devices:
    // the link connects but no audio sink ever appears
    if (!d.trusted) d.trusted = true
  } catch (e) {
    return fail(e)
  }
  d.connect_device().catch(fail)
}

// Start or stop BlueZ discovery without blocking: AstalBluetooth's start_discovery() waits for the
// reply, which froze the shell for ~110ms as the panel opened.
function bluez(path: string, iface: string, method: string) {
  return new Promise<GLib.Variant>((resolve, reject) =>
    Gio.DBus.system.call(
      "org.bluez", path, iface, method, null, null, Gio.DBusCallFlags.NONE, -1, null,
      (_, res) => {
        try {
          resolve(Gio.DBus.system.call_finish(res))
        } catch (e) {
          reject(e)
        }
      },
    ),
  )
}

async function discovery(address: string, on: boolean) {
  const reply = await bluez("/", "org.freedesktop.DBus.ObjectManager", "GetManagedObjects")
  const [objects] = reply.recursiveUnpack() as [Record<string, Record<string, { Address?: string }>>]
  const path = Object.keys(objects).find((p) => objects[p]["org.bluez.Adapter1"]?.Address === address)
  if (!path) throw new Error(`no adapter ${address}`)
  await bluez(path, "org.bluez.Adapter1", on ? "StartDiscovery" : "StopDiscovery")
}

// BlueZ counts one discovery session per D-Bus client and both owners are this process, so they share
// it: discovery runs while either wants it. One call at a time; the loop catches up when an owner left
// (or came back) while a call was still running, so discovery is never left on. Call again when the
// adapter's power changes.
const owners = new Set<"cc" | "settings">()
let scanning = false // our own discovery session
let busy = false
export async function wantScan(owner: "cc" | "settings", on: boolean) {
  const bt = AstalBluetooth.get_default()
  if (on) owners.add(owner)
  else owners.delete(owner)
  if (!bt.adapter?.powered) scanning = false // BlueZ ends the session with the power
  if (busy) return
  busy = true
  try {
    while (owners.size > 0 !== scanning && bt.adapter?.powered) {
      const next = owners.size > 0
      await discovery(bt.adapter.address, next)
      scanning = next
    }
  } catch (e) {
    console.error(`bluetooth: ${e}`)
  }
  busy = false
}
