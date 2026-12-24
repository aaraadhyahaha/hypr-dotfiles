import { batteryStatus, type BatteryState } from "../modules/batteryModel.ts"

// Pure logic of the sound, Wi-Fi, Bluetooth and battery menus (system.ts).

const STEP = 0.05 // a wheel notch

/** the volume after scrolling by `dy` notches (down is quieter). A boosted one can come down, not go further up */
export const scrolled = (volume: number, dy: number) =>
  Math.max(0, Math.min(Math.max(1, volume), Math.round((volume - dy * STEP) * 1000) / 1000))

/** the same steps as the bar's icon (common/icons.ts) */
export const bars = (strength: number) => (strength > 66 ? "wifi" : strength > 33 ? "wifi_2_bar" : "wifi_1_bar")

/**
 * Rows keep their places while a menu is open: signal strength would shuffle them under the pointer.
 * `seen` is the order so far; what is new goes to its end. Empty it as the menu opens.
 */
export function keepOrder<T>(seen: string[], items: T[], id: (item: T) => string): T[] {
  for (const i of items) if (!seen.includes(id(i))) seen.push(id(i))
  return [...items].sort((a, b) => seen.indexOf(id(a)) - seen.indexOf(id(b)))
}

/** where the power comes from, and under it how long that lasts */
export function batteryNote(b: BatteryState): string {
  const source = `Power source: ${b.discharging ? "Battery" : "Power Adapter"}`
  const status = batteryStatus(b)
  // held at the charge limit: the first line has said "plugged in" already
  const second = status === "Plugged in" ? "Not charging" : status.replace(" h ", " hr ")
  return second ? `${source}\n${second}` : source
}

/** `end`: where the limit stops it, 0 when that isn't known */
export const limitText = (end: number) => (end > 0 && end < 100 ? `Limit Charge to ${end}%` : "Limit Charge")
