import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Polkit from "gi://Polkit?version=1.0"
import PolkitAgent from "gi://PolkitAgent?version=1.0"
import { type Verdict, verdict } from "../lock/lockModel.ts"
import { type Details, pickUid } from "./authModel.ts"

// The session's polkit agent (auth.prompt): polkit calls it when a program needs an admin's password.
// Spoken over D-Bus directly: a PolkitAgent.Listener can't be written in GJS. PolkitAgent.Session does check the
// password, in polkit's own helper, which tells polkit the result itself: nothing here can grant anything.

const POLKIT = "org.freedesktop.PolicyKit1"
const PATH = "/org/tacet/PolicyKit1/AuthenticationAgent"
const XML = `<node><interface name="org.freedesktop.PolicyKit1.AuthenticationAgent">
  <method name="BeginAuthentication">
    <arg type="s" direction="in"/><arg type="s" direction="in"/><arg type="s" direction="in"/>
    <arg type="a{ss}" direction="in"/><arg type="s" direction="in"/><arg type="a(sa{sv})" direction="in"/>
  </method>
  <method name="CancelAuthentication"><arg type="s" direction="in"/></method>
</interface></node>`

export type Ask = {
  action: string
  message: string
  details: Details
  user: string | null // whose password, when it isn't one's own
  check: (password: string) => Promise<Verdict>
  cancel: () => void
}
/** puts the question on screen; returns what takes it away */
export type Show = (ask: Ask) => () => void

type Job = { cookie: string; ask: Ask; end: (ok: boolean) => void }

const queue: Job[] = [] // one question at a time: the first is on screen
// held for good: once GJS collects it, polkit's calls reach nobody and every request fails without a card
let exported: Gio.DBusExportedObject | null = null
let hide: (() => void) | null = null

function add(job: Job, show: Show) {
  queue.push(job)
  if (queue.length === 1) hide = show(job.ask)
}

function settle(job: Job, ok: boolean, show: Show) {
  const i = queue.indexOf(job)
  if (i < 0) return // over already
  queue.splice(i, 1)
  job.end(ok)
  if (i > 0) return
  hide?.()
  hide = queue.length ? show(queue[0].ask) : null
}

/** one try. The helper starts only now: a question that is cancelled never counts as a failed login */
function tryPassword(uid: number, cookie: string, password: string, hold: (s: PolkitAgent.Session | null) => void) {
  return new Promise<Verdict>((done) => {
    const session = PolkitAgent.Session.new(Polkit.UnixUser.new(uid) as Polkit.UnixUser, cookie)
    let asked = false
    let said = ""
    hold(session)
    session.connect("request", () => {
      if (asked) return session.cancel() // a second question, which there is no field for
      asked = true
      session.response(password)
    })
    session.connect("show-error", (_, text) => (said += `${text}\n`))
    session.connect("show-info", (_, text) => (said += `${text}\n`))
    session.connect("completed", (_, gained) => {
      hold(null)
      done(verdict(gained ? 0 : asked ? 1 : 2, said))
    })
    session.initiate()
  })
}

/** Registers for `subject` and stays registered when polkit restarts. `failed`: there is no agent now. */
export function startAgent(subject: GLib.Variant, show: Show, failed: (why: string) => void) {
  const bus = Gio.DBus.system
  let owner: string | null = null

  const agent = {
    BeginAuthenticationAsync(
      [action, message, , details, cookie, identities]: [string, string, string, Details, string, [string, Record<string, GLib.Variant>][]],
      call: Gio.DBusMethodInvocation,
    ) {
      // any program can call this; only polkit may
      if (!owner || call.get_sender() !== owner) return call.return_dbus_error(`${POLKIT}.Error.NotAuthorized`, "only polkit may ask")
      const self = Number(new Gio.Credentials().get_unix_user())
      const uid = pickUid(identities.filter(([kind]) => kind === "unix-user").map(([, v]) => Number(v.uid.deepUnpack())), self)
      if (uid === null) return call.return_dbus_error(`${POLKIT}.Error.Failed`, "nobody whose password could be asked for")
      let session: PolkitAgent.Session | null = null
      const job: Job = {
        cookie,
        end(ok) {
          session?.cancel()
          if (ok) call.return_value(null)
          else call.return_dbus_error(`${POLKIT}.Error.Cancelled`, "cancelled")
        },
        ask: {
          action,
          message,
          details,
          user: uid === self ? null : (Polkit.UnixUser.new(uid) as Polkit.UnixUser).get_name(),
          cancel: () => settle(job, false, show),
          async check(password) {
            const v = await tryPassword(uid, cookie, password, (s) => (session = s))
            if (v.kind === "open") settle(job, true, show)
            return v
          },
        },
      }
      add(job, show)
    },
    CancelAuthenticationAsync([cookie]: [string], call: Gio.DBusMethodInvocation) {
      if (!owner || call.get_sender() !== owner) return call.return_dbus_error(`${POLKIT}.Error.NotAuthorized`, "only polkit may cancel")
      for (const job of queue.filter((j) => j.cookie === cookie)) settle(job, false, show)
      call.return_value(null)
    },
  }
  exported = Gio.DBusExportedObject.wrapJSObject(XML, agent)
  exported.export(bus, PATH)

  const register = (again: boolean) =>
    bus.call(
      POLKIT, `/${POLKIT.replaceAll(".", "/")}/Authority`, `${POLKIT}.Authority`, "RegisterAuthenticationAgent",
      GLib.Variant.new_tuple([subject, GLib.Variant.new_string(GLib.getenv("LANG") ?? "C"), GLib.Variant.new_string(PATH)]),
      null, Gio.DBusCallFlags.NONE, -1, null,
      (_, res) => {
        try {
          bus.call_finish(res)
        } catch (e) {
          // a shell that has just been restarted: polkit may not have noticed that the old one is gone
          if (again) GLib.timeout_add(GLib.PRIORITY_DEFAULT, 1500, () => (register(false), GLib.SOURCE_REMOVE))
          else failed((e as Error).message)
        }
      },
    )
  // polkit forgets its agents when it restarts (an update)
  Gio.bus_watch_name(Gio.BusType.SYSTEM, POLKIT, Gio.BusNameWatcherFlags.AUTO_START,
    (_c, _n, now) => {
      owner = now
      register(true)
    },
    () => {
      owner = null
      for (const job of [...queue]) settle(job, false, show)
    })
}
