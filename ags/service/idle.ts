import GLib from "gi://GLib"
import { execAsync } from "ags/process"
import { HYPRIDLE_RUN } from "./caffeine"
import { idleConfig } from "./idleModel.ts"
import { prefs, updatePrefs } from "./prefs"
import type { Prefs } from "./prefsModel.ts"
import { saveText } from "./stateFile"

const FILE = `${GLib.get_user_state_dir()}/ags/hypridle.conf`

// Only a running hypridle is restarted (stopped means keep awake). The old one has to be gone before
// the new one starts, and the new one has to be up before the next change looks for it.
const RESTART = `
pgrep -x hypridle >/dev/null || exit 0
pkill -x hypridle
i=0
while pgrep -x hypridle >/dev/null; do
  [ $i -lt 40 ] || exit 1
  i=$((i + 1))
  sleep 0.05
done
setsid "$1" >/dev/null 2>&1 &
i=0
until pgrep -x hypridle >/dev/null; do
  [ $i -lt 40 ] || exit 1
  i=$((i + 1))
  sleep 0.05
done
`

let restarting: Promise<unknown> = Promise.resolve()

export function setIdle(patch: Partial<Pick<Prefs, "dimAfter" | "lockAfter" | "sleepAfter">>) {
  updatePrefs(patch)
  if (!saveText(FILE, idleConfig(prefs.get()), "idle")) return
  // one at a time: two restarts at once would leave two hypridles
  restarting = restarting.then(() => execAsync(["sh", "-c", RESTART, "sh", HYPRIDLE_RUN]).catch(console.error))
}
