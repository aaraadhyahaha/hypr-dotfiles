import GLib from "gi://GLib"
import { createBinding, createComputed, createState } from "ags"
import AstalNetwork from "gi://AstalNetwork?version=0.1"
import { checkPlane, planeOn, setPlane } from "../../bar/quicksettings/cc"
import { attempt, connect, networks, openNetworkSettings, saved, signal, subline } from "../../bar/quicksettings/wifi"
import { attemptText } from "../../bar/quicksettings/wifiModel"
import type { ListItem, Page } from "../types"

const wifiDevice = AstalNetwork.get_default().wifi
const present = createState(!!wifiDevice)[0]
const enabled = wifiDevice ? createBinding(wifiDevice, "enabled") : createState(false)[0]

// bindings made inside a computed are dropped and remade on each run, and all dropped with its last
// subscriber, so per-network signals don't pile up
const items = createComputed((): ListItem[] => {
  if (!wifiDevice || !enabled()) return []
  const aps = createBinding(wifiDevice, "accessPoints")()
  const active = createBinding(wifiDevice, "activeAccessPoint")()
  for (const ap of aps) createBinding(ap, "strength")()
  const tried = attempt()
  return networks(aps, active).map((ap) => {
    const ssid = ap.ssid!
    const joining = attemptText(tried, ssid)
    const on = active?.ssid === ssid && !joining
    const again = tried?.ssid === ssid && !!tried.failed && tried.fresh // its password was wrong
    const locked = !on && ap.requiresPassword && (!saved(ap) || again)
    return {
      id: ssid,
      label: ssid,
      sub: joining ?? subline(ap, on),
      icon: signal(ap.strength),
      on,
      onClick: () => {
        if (on) wifiDevice.deactivate_connection().catch(() => {})
        else if (!locked) connect(ap, null)
      },
      ask: locked ? { placeholder: `Password for ${ssid}`, submit: (text) => connect(ap, text) } : undefined,
    }
  })
})

export const wifi: Page = {
  id: "wifi",
  title: "Wi-Fi",
  icon: "wifi",
  groups: [
    [
      {
        kind: "switch",
        label: "Wi-Fi",
        value: enabled,
        set: (on) => wifiDevice && (wifiDevice.enabled = on),
        visible: present,
      },
      { kind: "switch", label: "Airplane mode", hint: "Turns off Wi-Fi and Bluetooth", value: planeOn, set: setPlane },
    ],
    [
      {
        kind: "list",
        label: "Networks",
        items,
        empty: enabled.as((e) => (!wifiDevice ? "No Wi-Fi device" : e ? "Searching…" : "Wi-Fi is off")),
      },
    ],
    [
      {
        kind: "go",
        label: "Network settings",
        onClick: openNetworkSettings,
        visible: createState(GLib.find_program_in_path("nm-connection-editor") !== null)[0],
      },
    ],
  ],
  refresh: checkPlane,
  onShow: () => {
    if (wifiDevice?.enabled) wifiDevice.scan()
  },
}
