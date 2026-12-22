import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"

// awake = hypridle stopped, so the screen never idles off. Shared by the Control Center, the bar's
// pill and the launcher.
export const [awake, setAwake] = createState(false)

// starts hypridle with the timers set in Settings
export const HYPRIDLE_RUN = `${GLib.get_user_config_dir()}/hypr/scripts/hypridle-run.sh`

// pgrep exits non-zero when hypridle isn't running
export const caffeineOn = () =>
  execAsync(["pgrep", "-x", "hypridle"]).then(
    () => false,
    () => true,
  ).then((a) => {
    setAwake(a)
    return a
  })

export const setCaffeine = (on: boolean) => {
  setAwake(on)
  const argv = on ? ["pkill", "-x", "hypridle"] : ["sh", "-c", 'setsid "$1" >/dev/null 2>&1 &', "sh", HYPRIDLE_RUN]
  return execAsync(argv).catch(console.error)
}

// clicks update the state directly; a slow check catches hypridle started or killed elsewhere
let watching = false
export function watchCaffeine() {
  if (watching) return
  watching = true
  caffeineOn()
  GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 30, () => {
    caffeineOn()
    return GLib.SOURCE_CONTINUE
  })
}
