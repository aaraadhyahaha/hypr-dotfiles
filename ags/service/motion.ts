import GLib from "gi://GLib"
import { createState, type Accessor } from "ags"
import { execAsync } from "ags/process"
import { AGENDA_DAYS, parseAgenda, type MotionTask } from "./motionModel"
import { fetchText, HttpError, secret } from "./remote"

// Open Motion tasks for the desktop's Motion widget (~/Projects/motion): overdue, today and the
// next 13 days. Read-only: only GET /api/agenda.
// /api takes only the owner's cookie session, so `scripts/motion-login.sh` signs in once and puts
// the session id (never the password) in the keyring. Each use keeps the session alive.
// Refreshes on start and every 5 minutes while the desktop can be seen.

export type MotionProblem = "no-token" | "auth" | "offline" | "error" | null

const ORIGIN = "https://motion.motion-worker.workers.dev"
const EVERY_S = 300

const [tasks, setTasks] = createState<MotionTask[] | null>(null)
const [problem, setProblem] = createState<MotionProblem>(null)
export { tasks as motionTasks, problem as motionProblem }

let sid: string | null = null
let running = false

export async function refreshMotion() {
  if (running) return
  running = true
  try {
    sid ??= await secret("motion")
    if (!sid) {
      setProblem("no-token")
      return
    }
    const got = parseAgenda(await fetchText(`${ORIGIN}/api/agenda?days=${AGENDA_DAYS}`, { Cookie: `__Host-sid=${sid}` }))
    if (!got) throw new Error("unreadable agenda")
    setTasks(got)
    setProblem(null)
  } catch (e) {
    // keep the last good tasks on screen; the widget says what's wrong
    if (e instanceof HttpError && (e.status === 401 || e.status === 403)) {
      sid = null // re-read the keyring next time: signing in again replaces it
      setProblem("auth")
    } else if (e instanceof HttpError) {
      console.error("motion:", e.message)
      setProblem("error")
    } else if (e instanceof GLib.Error) {
      setProblem("offline")
    } else {
      console.error("motion: refresh failed", e)
      setProblem("error")
    }
  } finally {
    running = false
  }
}

let started = false

// call from any widget that shows Motion data; the first call starts the refresh loop.
// While the desktop is hidden, ticks are skipped and one catch-up read runs when it shows.
export function useMotion(live: Accessor<boolean>) {
  if (started) return
  started = true
  let stale = false
  refreshMotion()
  GLib.timeout_add_seconds(GLib.PRIORITY_LOW, EVERY_S, () => {
    if (live.get()) refreshMotion()
    else stale = true
    return GLib.SOURCE_CONTINUE
  })
  live.subscribe(() => {
    if (live.get() && stale) {
      stale = false
      refreshMotion()
    }
  })
}

export function openMotion(path = "/") {
  execAsync(["xdg-open", `${ORIGIN}${path}`]).catch(console.error)
}
