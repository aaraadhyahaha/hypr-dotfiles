import AstalBattery from "gi://AstalBattery?version=0.1"
import { execAsync } from "ags/process"
import { batteryStatus } from "../widget/bar/modules/batteryModel.ts"
import { playSound } from "./sound"
import { lowMark } from "./soundModel.ts"

/** says so once at 20% and once at 10%, with a sound of its own */
export function watchBattery() {
  const bat = AstalBattery.get_default()
  if (!bat?.isPresent) return
  let before: number | null = null
  const check = () => {
    const now = Math.round(bat.percentage * 100)
    const discharging = bat.state === AstalBattery.State.DISCHARGING
    const mark = lowMark(before, now, discharging)
    before = now
    if (mark === null) return
    const left = batteryStatus({ charging: false, full: false, discharging, toEmpty: bat.timeToEmpty, toFull: 0 })
    execAsync([
      "notify-send", "-a", "Battery", "-i", "battery-low", "-h", "boolean:suppress-sound:true",
      "Battery low", left ? `${now}% · ${left}` : `${now}% left`,
    ]).catch(console.error)
    playSound("warn")
  }
  bat.connect("notify::percentage", check)
  check()
}
