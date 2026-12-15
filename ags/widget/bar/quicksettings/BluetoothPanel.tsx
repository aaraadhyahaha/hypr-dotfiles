import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { Gtk } from "ags/gtk4"
import { createBinding, createComputed, For, onCleanup } from "ags"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import { bloomRow } from "../../common/bloom"
import { page } from "./cc"
import { Panel, Row, Check, Sep, List } from "./Panel"

type Device = AstalBluetooth.Device

// BlueZ's freedesktop icon names → Material Symbols
function deviceIcon(icon: string) {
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
const named = (d: Device) => {
  const n = d.alias || d.name
  return !!n && n.replace(/[-:]/g, "") !== d.address.replace(/:/g, "")
}

// astal reports 0..1, or a negative value when the device doesn't say
const battery = (b: number) => (b < 0 ? "" : `${Math.round(b <= 1 ? b * 100 : b)}%`)

function DeviceRow({ d }: { d: Device }) {
  const connected = createBinding(d, "connected")
  const paired = createBinding(d, "paired")
  const connecting = createBinding(d, "connecting")
  const sub = createComputed(() =>
    connecting() ? "Connecting…" : connected() ? "Connected" : paired() ? "Paired" : "Available",
  )
  const level = createBinding(d, "batteryPercentage")
  const batt = createComputed(() => (connected() ? battery(level()) : ""))

  return (
    <Row
      icon={deviceIcon(d.icon ?? "")}
      title={d.alias || d.name}
      sub={sub}
      selected={connected}
      end={
        <box spacing={8}>
          <label class="pnl-row-end" label={batt} visible={batt.as(Boolean)} />
          <Check on={connected} />
        </box>
      }
      onClick={() => {
        const fail = (e: unknown) => console.error(`bluetooth: ${e}`)
        if (d.connected) return d.disconnect_device().catch(fail)
        try {
          if (!d.paired) d.pair()
          // with no agent running, bluez rejects A2DP/HFP from untrusted devices:
          // the link connects but no audio sink ever appears
          if (!d.trusted) d.trusted = true
        } catch (e) {
          return fail(e)
        }
        d.connect_device().catch(fail)
      }}
    />
  )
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

export default function BluetoothPanel() {
  const bt = AstalBluetooth.get_default()
  const powered = createBinding(bt, "isPowered")
  const devices = createBinding(bt, "devices")
  const connected = createBinding(bt, "isConnected")
  const discovering = createBinding(bt, "adapter", "discovering").as(Boolean)

  // connected, then paired, then whatever discovery turns up (named ones only)
  const list = createComputed(() => {
    connected()
    if (!powered()) return []
    const rank = (d: Device) => (d.connected ? 0 : d.paired ? 1 : 2)
    return devices()
      .filter(named)
      .sort((a, b) => rank(a) - rank(b) || (a.alias || a.name).localeCompare(b.alias || b.name))
  })

  const status = createComputed(() => {
    connected()
    if (!powered()) return "Off"
    const d = devices().find((d) => d.connected)
    return d ? `Connected to ${d.alias || d.name}` : "Not connected"
  })

  // discover only while the panel is on screen. One call at a time; the loop catches up when the
  // panel closed (or reopened) while a call was still running, so discovery is never left on.
  let want = false
  let scanning = false // our own discovery session
  let busy = false
  const scan = async (on: boolean) => {
    want = on
    if (!bt.adapter?.powered) scanning = false // BlueZ ends the session with the power
    if (busy) return
    busy = true
    try {
      while (want !== scanning && bt.adapter?.powered) {
        const next = want
        await discovery(bt.adapter.address, next)
        scanning = next
      }
    } catch (e) {
      console.error(`bluetooth: ${e}`)
    }
    busy = false
  }
  onCleanup(page.subscribe(() => scan(page.get() === "bt")))
  onCleanup(powered.subscribe(() => scan(page.get() === "bt" && powered.get())))

  return (
    <Panel tone="violet" title="Bluetooth" sub={status} on={powered} onToggle={() => bt.toggle()}>
      <List>
        <For each={list}>{(d: Device) => <DeviceRow d={d} />}</For>
        <label
          class="bloom-bare bloom-muted"
          xalign={0}
          visible={list.as((l) => l.length === 0)}
          label={powered.as((p) => (p ? "No devices" : "Bluetooth is off"))}
        />
      </List>
      <Sep />
      <box orientation={Gtk.Orientation.VERTICAL} sensitive={powered}>
        {bloomRow({
          text: discovering.as((s) => (s ? "Scanning…" : "Scan for devices")),
          icon: "bluetooth_searching",
          tone: "slate",
          onClick: () => void scan(!bt.adapter?.discovering),
        })}
      </box>
    </Panel>
  )
}
