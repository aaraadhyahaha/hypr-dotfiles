import { Gtk } from "ags/gtk4"
import { createBinding, createComputed, For, onCleanup } from "ags"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import { bloomRow } from "../../common/bloom"
import { closeCC, page } from "./cc"
import { Panel, Row, Check, Sep, List } from "./Panel"
import { openSettings } from "../../settings/open"
import { battery, deviceIcon, listed, state, toggleDevice, wantScan } from "./bluetooth"

type Device = AstalBluetooth.Device

function DeviceRow({ d }: { d: Device }) {
  const connected = createBinding(d, "connected")
  const paired = createBinding(d, "paired")
  const connecting = createBinding(d, "connecting")
  const sub = createComputed(() => state(connecting(), connected(), paired()))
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
      onClick={() => toggleDevice(d)}
    />
  )
}

export default function BluetoothPanel() {
  const bt = AstalBluetooth.get_default()
  const powered = createBinding(bt, "isPowered")
  const devices = createBinding(bt, "devices")
  const connected = createBinding(bt, "isConnected")
  const discovering = createBinding(bt, "adapter", "discovering").as(Boolean)

  const list = createComputed(() => {
    connected()
    return powered() ? listed(devices()) : []
  })

  const status = createComputed(() => {
    connected()
    if (!powered()) return "Off"
    const d = devices().find((d) => d.connected)
    return d ? `Connected to ${d.alias || d.name}` : "Not connected"
  })

  // discover only while the panel is on screen
  const scan = (on: boolean) => wantScan("cc", on)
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
      {bloomRow({
        text: "Bluetooth settings…",
        icon: "settings",
        tone: "slate",
        onClick: () => {
          closeCC()
          openSettings("bluetooth")
        },
      })}
    </Panel>
  )
}
