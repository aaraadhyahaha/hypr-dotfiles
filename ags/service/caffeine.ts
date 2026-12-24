import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { idleState } from "./idleModel.ts"

// awake = hypridle runs without its timers, so the screen never idles off. It is never just stopped: it also
// starts the lock screen, for "Lock Screen" and before sleep. Shared by the Control Center, Settings and the launcher.
export const [awake, setAwake] = createState(false)

const RUN = `${GLib.get_user_config_dir()}/hypr/scripts/hypridle-run.sh`

// The old one has to be gone before the new one starts, and the new one up before the next look.
const RESTART = `
pkill -x hypridle
i=0
while pgrep -x hypridle >/dev/null; do
  [ $i -lt 40 ] || exit 1
  i=$((i + 1))
  sleep 0.05
done
setsid "$@" >/dev/null 2>&1 &
i=0
until pgrep -x hypridle >/dev/null; do
  [ $i -lt 40 ] || exit 1
  i=$((i + 1))
  sleep 0.05
done
`

// one thing at a time: two restarts at once would leave two hypridles
let queue: Promise<unknown> = Promise.resolve()
function next<T>(job: () => Promise<T>): Promise<T> {
  const done = queue.then(job)
  queue = done.catch(() => {})
  return done
}

const restart = (on: boolean) => execAsync(["sh", "-c", RESTART, "sh", RUN, ...(on ? ["--awake"] : [])])

// pgrep exits non-zero when hypridle isn't running
const look = () => execAsync(["pgrep", "-ax", "hypridle"]).then(idleState, () => idleState(""))

export const caffeineOn = () =>
  next(async () => {
    const state = await look()
    if (state !== "stopped") setAwake(state === "awake")
    return awake.get()
  })

export const setCaffeine = (on: boolean) => {
  setAwake(on)
  return next(() => restart(on)).catch(console.error)
}

/** the timers changed: they are read at the start. While awake they wait for the next one */
export const reloadIdle = () => next(async () => (await look()) === "timers" && restart(false)).catch(console.error)

// clicks update the state directly; a slow check catches a change made elsewhere, and starts a hypridle that is
// gone: without it nothing locks before sleep. Not in the first look, when autostart may still be starting it
let watching = false
export function watchCaffeine() {
  if (watching) return
  watching = true
  caffeineOn()
  GLib.timeout_add_seconds(GLib.PRIORITY_LOW, 30, () => {
    next(async () => {
      const state = await look()
      if (state === "stopped") await restart(awake.get())
      else setAwake(state === "awake")
    }).catch(console.error)
    return GLib.SOURCE_CONTINUE
  })
}
