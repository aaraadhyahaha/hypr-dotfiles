import type { Prefs } from "./prefsModel.ts"

type Timers = Pick<Prefs, "dimAfter" | "lockAfter" | "sleepAfter">

const listener = (timeout: number, lines: string[]) =>
  timeout > 0 ? `\nlistener {\n    timeout = ${timeout}\n${lines.map((l) => `    ${l}\n`).join("")}}\n` : ""

/** hypr/hypridle.conf with the saved timeouts in it; 0 leaves that listener out */
export function idleConfig({ dimAfter, lockAfter, sleepAfter }: Timers): string {
  return (
    "general {\n    lock_cmd = pidof hyprlock || hyprlock\n    before_sleep_cmd = loginctl lock-session\n}\n" +
    listener(dimAfter, ["on-timeout = brightnessctl -s set 10%", "on-resume = brightnessctl -r"]) +
    listener(lockAfter, ["on-timeout = loginctl lock-session"]) +
    listener(sleepAfter, ["on-timeout = systemctl suspend"])
  )
}
