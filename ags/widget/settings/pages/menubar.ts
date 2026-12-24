import { prefs, updatePrefs } from "../../../service/prefs"
import type { Prefs } from "../../../service/prefsModel"
import type { Page, Row } from "../types"

type BarKey = { [K in keyof Prefs]: K extends `bar${string}` ? K : never }[keyof Prefs]
const show = (key: BarKey, label: string): Row => ({
  kind: "switch",
  label,
  value: prefs.as((p) => p[key]),
  set: (on) => updatePrefs({ [key]: on }),
})

export const menubar: Page = {
  id: "menubar",
  title: "Menu Bar",
  icon: "desktop_windows",
  groups: [
    [
      show("barBluetooth", "Bluetooth"),
      show("barSound", "Sound"),
      show("barBatteryPercent", "Battery percentage"),
    ],
    [show("barCpu", "CPU"), show("barMemory", "Memory")],
    [show("barDate", "Date")],
  ],
}
