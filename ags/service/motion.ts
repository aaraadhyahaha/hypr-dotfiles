import GLib from "gi://GLib"
import Gio from "gi://Gio"
import Soup from "gi://Soup?version=3.0"
import Secret from "gi://Secret"
import { createState, type Accessor } from "ags"
import { execAsync } from "ags/process"
import { AGENDA_DAYS, parseAgenda, type MotionTask } from "./motionModel"

// Open Motion tasks for the desktop's Motion widget (~/Projects/motion): overdue, today and the
// next 13 days. Read-only: only GET /api/agenda.
// /api takes only the owner's cookie session, so `scripts/motion-login.sh` signs in once and puts
// the session id (never the password) in the keyring. Each use keeps the session alive.
// Refreshes on start and every 5 minutes while the desktop can be seen.

export type MotionProblem = "no-token" | "auth" | "offline" | "error" | null

const ORIGIN = "https://motion.motion-worker.workers.dev"
const EVERY_S = 300
const UNLOCK_S = 3

const [tasks, setTasks] = createState<MotionTask[] | null>(null)
const [problem, setProblem] = createState<MotionProblem>(null)
export { tasks as motionTasks, problem as motionProblem }

// secret-tool stores under its generic schema, so match on the attribute alone
const SCHEMA = Secret.Schema.new("org.freedesktop.Secret.Generic", Secret.SchemaFlags.DONT_MATCH_NAME, {
  service: Secret.SchemaAttributeType.STRING,
})

// At login the shell is up before the password is typed (lock.screen), and a lookup in a locked keyring asks
// for it a second time. So wait until the lock screen has opened the login keyring.
function loginKeyring(): Promise<void> {
  const locked = () => {
    try {
      const [value] = Gio.DBus.session.call_sync(
        "org.freedesktop.secrets", "/org/freedesktop/secrets/collection/login", "org.freedesktop.DBus.Properties", "Get",
        new GLib.Variant("(ss)", ["org.freedesktop.Secret.Collection", "Locked"]), null, Gio.DBusCallFlags.NONE, 1000, null,
      ).deepUnpack() as [GLib.Variant]
      return value.unpack() === true
    } catch {
      return false // no such keyring: nothing to wait for
    }
  }
  return new Promise((resolve) => {
    if (!locked()) return resolve()
    GLib.timeout_add_seconds(GLib.PRIORITY_LOW, UNLOCK_S, () => {
      if (locked()) return GLib.SOURCE_CONTINUE
      resolve()
      return GLib.SOURCE_REMOVE
    })
  })
}

function lookupToken(): Promise<string | null> {
  return new Promise((resolve) => {
    Secret.password_lookup(SCHEMA, { service: "motion" }, null, (_s, res) => {
      try {
        resolve(Secret.password_lookup_finish(res)?.trim() || null)
      } catch (e) {
        console.error("motion: keyring lookup failed", e)
        resolve(null)
      }
    })
  })
}

class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`)
  }
}

const session = new Soup.Session({ timeout: 20, userAgent: "ags-desktop" })

function get(path: string, sid: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const msg = Soup.Message.new("GET", `${ORIGIN}${path}`)
    if (!msg) return reject(new Error(`bad url ${path}`))
    msg.get_request_headers().append("Cookie", `__Host-sid=${sid}`)
    msg.get_request_headers().append("Accept", "application/json")
    session.send_and_read_async(msg, GLib.PRIORITY_DEFAULT, null, (_s, res) => {
      try {
        const bytes = session.send_and_read_finish(res)
        const status = msg.get_status()
        if (status < 200 || status >= 300) return reject(new HttpError(status))
        resolve(new TextDecoder().decode(bytes.get_data() ?? new Uint8Array()))
      } catch (e) {
        reject(e) // network: DNS, refused, timeout
      }
    })
  })
}

let sid: string | null = null
let running = false

export async function refreshMotion() {
  if (running) return
  running = true
  try {
    if (!sid) await loginKeyring()
    sid ??= await lookupToken()
    if (!sid) {
      setProblem("no-token")
      return
    }
    const got = parseAgenda(await get(`/api/agenda?days=${AGENDA_DAYS}`, sid))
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
