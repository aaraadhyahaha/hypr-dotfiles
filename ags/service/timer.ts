import GLib from "gi://GLib"
import { createState } from "ags"
import { interval } from "ags/time"
import { playSound } from "./sound"
import { readText, saveText } from "./stateFile"
import { type Timer, splitDue, sanitize, timerTitle, fmtClock } from "./timerModel"

// Countdown timers started from the launcher (`timer 10m tea`). Each keeps its wall-clock
// end on disk, so it survives a restart and still fires after a suspend (a monotonic
// timeout would pause while the machine sleeps).

const FILE = `${GLib.get_user_data_dir()}/ags/timers.json`

export const [timers, setTimers] = createState<Timer[]>([])

let tick: ReturnType<typeof interval> | null = null

function load(): Timer[] {
  try {
    const text = readText(FILE)
    if (text !== null) return sanitize(JSON.parse(text))
  } catch {
    // corrupt: start empty
  }
  return []
}

function spawn(argv: string[]) {
  try {
    GLib.spawn_async(null, argv, null, GLib.SpawnFlags.SEARCH_PATH, null)
  } catch (e) {
    console.error("timer: spawn failed", e)
  }
}

// late: it ended while ags wasn't running
function ring(t: Timer, late: boolean) {
  const body = late ? `${timerTitle(t)} · ended ${fmtClock(t.endWall)}` : timerTitle(t)
  spawn(["notify-send", "-a", "Timer", ...(late ? [] : ["-h", "boolean:suppress-sound:true"]), "Timer done", body])
  if (!late) playSound("done")
}

function commit(list: Timer[]) {
  setTimers(list)
  saveText(FILE, JSON.stringify(list), "timer")
  // one shared 1 s poll, only while something is counting
  if (list.length && !tick) tick = interval(1000, check)
  else if (!list.length && tick) {
    tick.cancel()
    tick = null
  }
}

function check() {
  const { live, due } = splitDue(timers.get(), Date.now())
  if (!due.length) return
  due.forEach((t) => ring(t, false))
  commit(live)
}

export function addTimer(secs: number, label = ""): Timer {
  const list = timers.get()
  const id = list.reduce((m, t) => Math.max(m, t.id), 0) + 1
  const t: Timer = { id, label: label.trim(), secs, endWall: Date.now() + secs * 1000 }
  commit(splitDue([...list, t], Date.now()).live)
  return t
}

export function cancelTimer(id: number) {
  commit(timers.get().filter((t) => t.id !== id))
}

// called once at startup (app.ts): resume what was counting, report what ended meanwhile
export function restoreTimers() {
  const { live, due } = splitDue(load(), Date.now())
  due.forEach((t) => ring(t, true))
  commit(live)
}
