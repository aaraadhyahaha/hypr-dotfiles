import { createBinding, createComputed } from "ags"
import AstalBluetooth from "gi://AstalBluetooth?version=0.1"
import { battery, deviceIcon, listed, state, toggleDevice, wantScan } from "../../bar/quicksettings/bluetooth"
import type { ListItem, Page } from "../types"

const bt = AstalBluetooth.get_default()
const powered = createBinding(bt, "isPowered")
const present = createBinding(bt, "adapter").as(Boolean)

// bindings made inside a computed are dropped and remade on each run, and all dropped with its last
// subscriber, so per-device signals don't pile up
const items = createComputed((): ListItem[] => {
  if (!powered()) return []
  const devices = createBinding(bt, "devices")()
  const read = new Map(
    devices.map((d) => {
      createBinding(d, "alias")()
      return [
        d,
        {
          connected: createBinding(d, "connected")(),
          paired: createBinding(d, "paired")(),
          connecting: createBinding(d, "connecting")(),
          level: createBinding(d, "batteryPercentage")(),
        },
      ]
    }),
  )
  return listed(devices).map((d) => {
    const s = read.get(d)!
    return {
      id: d.address,
      label: d.alias || d.name,
      sub: state(s.connecting, s.connected, s.paired),
      icon: deviceIcon(d.icon ?? ""),
      end: s.connected ? battery(s.level) : "",
      on: s.connected,
      onClick: () => toggleDevice(d),
    }
  })
})

let unwatch: (() => void) | null = null

export const bluetooth: Page = {
  id: "bluetooth",
  title: "Bluetooth",
  icon: "bluetooth",
  groups: [
    [{ kind: "switch", label: "Bluetooth", value: powered, set: () => bt.toggle(), visible: present }],
    [
      {
        kind: "list",
        label: "Devices",
        items,
        empty: createComputed(() => (!present() ? "No Bluetooth adapter" : powered() ? "No devices" : "Bluetooth is off")),
      },
    ],
  ],
  onShow: () => {
    wantScan("settings", true)
    // discovery ends with the adapter's power; start it again when that returns
    unwatch ??= powered.subscribe(() => wantScan("settings", true))
  },
  onHide: () => {
    unwatch?.()
    unwatch = null
    wantScan("settings", false)
  },
}
