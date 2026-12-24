import { createBinding, createComputed } from "ags"
import type AstalBattery from "gi://AstalBattery?version=0.1"
import { prefs } from "../../../service/prefs"
import Icon from "../../common/Icon"
import { batteryIcon } from "../../common/icons"

const LOW = 0.2

export default function BatteryTitle({ bat }: { bat: AstalBattery.Device }) {
  const pct = createBinding(bat, "percentage")
  const charging = createBinding(bat, "charging")
  return (
    <box class={pct.as((p) => (p <= LOW ? "mb-low" : ""))}>
      <Icon name={createComputed(() => batteryIcon(pct(), charging()))} />
      <label class="mb-pct" xalign={1} visible={prefs.as((p) => p.barBatteryPercent)} label={pct.as((p) => `${Math.round(p * 100)}%`)} />
    </box>
  )
}
