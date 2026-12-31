import GLib from "gi://GLib"
import { createState } from "ags"
import { run, readSys, listDir } from "./cc"
import { clamp } from "../../../service/values"

// The backlight, shared by the Control Center's slider, the Settings app and the launcher.

// backlight level 0..100, or null without a backlight (or brightnessctl, which sets it).
// Read from sysfs, as brightnessctl does, so the CC can read it as it opens without spawning.
const hasBrightnessctl = GLib.find_program_in_path("brightnessctl") !== null
export const readBrightness = async (): Promise<number | null> => {
  const dev = listDir("/sys/class/backlight")[0]
  if (!hasBrightnessctl || !dev) return null
  const cur = Number(readSys(`/sys/class/backlight/${dev}/brightness`))
  const max = Number(readSys(`/sys/class/backlight/${dev}/max_brightness`))
  return max > 0 && Number.isFinite(cur) ? Math.round((cur * 100) / max) : null
}

// never 0: a black screen can't be turned back up by eye.
// A drag asks per pointer event: one brightnessctl runs at a time, then the latest value is sent.
let wanted: number | null = null
let writing: Promise<void> | null = null
export function setBrightness(pct: number): Promise<void> {
  wanted = clamp(Math.round(pct), 1, 100)
  writing ??= (async () => {
    while (wanted !== null) {
      const v = wanted
      wanted = null
      await run(["brightnessctl", "-c", "backlight", "set", `${v}%`])
    }
    writing = null
  })()
  return writing
}

// 0..100. brightnessctl has no change events: whoever shows it refreshes it as it opens
const [brightness, setLevel] = createState(0)
const [hasBacklight, setHasBacklight] = createState(false)
export const refreshBrightness = () =>
  readBrightness().then((n) => {
    setHasBacklight(n !== null)
    if (n !== null) setLevel(n)
  })
export { brightness, hasBacklight }
export function changeBrightness(pct: number) {
  setLevel(Math.round(pct))
  setBrightness(pct)
}
