import type { Prefs } from "./prefsModel.ts"

type Timers = Pick<Prefs, "dimAfter" | "lockAfter" | "sleepAfter">

const listener = (timeout: number, lines: string[]) =>
  timeout > 0 ? `\nlistener {\n    timeout = ${timeout}\n${lines.map((l) => `    ${l}\n`).join("")}}\n` : ""

/** hypr/hypridle.conf with the saved timeouts in it; 0 leaves that listener out */
export function idleConfig({ dimAfter, lockAfter, sleepAfter }: Timers): string {
  return (
    "general {\n    lock_cmd = test -x ~/.local/bin/tacet-lock && exec ~/.local/bin/tacet-lock; pidof hyprlock || hyprlock\n" +
    "    before_sleep_cmd = loginctl lock-session\n    inhibit_sleep = 3\n}\n" + // 3: sleep waits for the lock, whichever program
    listener(dimAfter, ["on-timeout = brightnessctl -s set 10%", "on-resume = brightnessctl -r"]) +
    listener(lockAfter, ["on-timeout = loginctl lock-session"]) +
    listener(sleepAfter, ["on-timeout = systemctl suspend"])
  )
}

/** what `pgrep -ax hypridle` says: no hypridle, one without timers ("Keep awake"), or the usual one */
export const idleState = (pgrep: string): "stopped" | "awake" | "timers" =>
  !pgrep.trim() ? "stopped" : pgrep.includes("hypridle-awake.conf") ? "awake" : "timers"
