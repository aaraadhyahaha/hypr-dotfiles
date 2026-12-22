import { createBinding, createComputed } from "ags"
import AstalBattery from "gi://AstalBattery?version=0.1"
import Icon from "../../common/Icon"
import { batteryIcon } from "../../common/icons"
import BatteryPanel, { hasPpd, profile, PROFILES, setPowerProfile } from "./BatteryPanel"
import { openSettings } from "../../settings/open"
import { contextMenu } from "../common/barMenu"

export default function Battery() {
  const bat = AstalBattery.get_default()
  const pct = createBinding(bat, "percentage")
  const charging = createBinding(bat, "charging")

  return (
    <menubutton
      class={pct.as((p) => (p <= 0.2 ? "battery low pulse" : "battery"))}
      visible={createBinding(bat, "isPresent")}
      $={contextMenu(() => [
        ...(hasPpd ? PROFILES.map((p) => ({ icon: p.icon, text: p.label, on: profile.get() === p.id, act: () => setPowerProfile(p.id) })) : []),
        { icon: "settings", text: "Battery Settings", act: () => openSettings("power") },
      ])}
    >
      <box spacing={6}>
        <Icon name={createComputed(() => batteryIcon(pct(), charging()))} fill class="lg bat" />
        <label label={pct.as((p) => `${Math.round(p * 100)}%`)} />
      </box>
      <BatteryPanel />
    </menubutton>
  )
}
