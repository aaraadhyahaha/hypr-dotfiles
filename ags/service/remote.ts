import GLib from "gi://GLib"
import Gio from "gi://Gio"
import Secret from "gi://Secret"
import Soup from "gi://Soup?version=3.0"

// Reading a web API with a key from the login keyring (svc.todoist).

const UNLOCK_S = 3

// secret-tool stores under its generic schema, so match on the attribute alone
const SCHEMA = Secret.Schema.new("org.freedesktop.Secret.Generic", Secret.SchemaFlags.DONT_MATCH_NAME, {
  service: Secret.SchemaAttributeType.STRING,
})

const SECRETS = "org.freedesktop.secrets"
const ROOT = "/org/freedesktop/secrets"

function ask(path: string, iface: string, method: string, args: GLib.Variant): unknown[] {
  return Gio.DBus.session
    .call_sync(SECRETS, path, iface, method, args, null, Gio.DBusCallFlags.NONE, 1000, null)
    .deepUnpack() as unknown[]
}

// Would a lookup now ask for a password? The key may be in another keyring than login, which opens the others
// with it. So an open login keyring is enough, and so is a key that can be read already: after the keyring
// service restarts, login stays locked while the user opens only the one that is needed.
function wouldAsk(service: string): boolean {
  try {
    const [open, locked] = ask(ROOT, "org.freedesktop.Secret.Service", "SearchItems", new GLib.Variant("(a{ss})", [{ service }])) as string[][]
    if (open.length || !locked.length) return false
    const [login] = ask(`${ROOT}/collection/login`, "org.freedesktop.DBus.Properties", "Get",
      new GLib.Variant("(ss)", ["org.freedesktop.Secret.Collection", "Locked"])) as [GLib.Variant]
    return login.unpack() === true
  } catch {
    return false // no such keyring: nothing to wait for
  }
}

// At login the shell is up before the password is typed (lock.screen), and a lookup in a locked keyring asks
// for it a second time. So wait until the lock screen has opened it.
function readable(service: string, locked?: () => void): Promise<void> {
  return new Promise((resolve) => {
    if (!wouldAsk(service)) return resolve()
    locked?.()
    GLib.timeout_add_seconds(GLib.PRIORITY_LOW, UNLOCK_S, () => {
      if (wouldAsk(service)) return GLib.SOURCE_CONTINUE
      resolve()
      return GLib.SOURCE_REMOVE
    })
  })
}

/** what `secret-tool store … service <service>` put there; null when there is none. `locked` is called when it has to wait for the keyring */
export async function secret(service: string, locked?: () => void): Promise<string | null> {
  await readable(service, locked)
  const read = last.then(() => lookup(service))
  last = read
  return read
}

// One read at a time. When the key is in a keyring that login opens in turn, the first read opens it, and
// gnome-keyring-daemon (51.1) can crash when two reads do that at once. It comes back with every keyring locked,
// and nobody left to give it the password. The gallery's previews read too, so one widget is enough for two.
let last: Promise<unknown> = Promise.resolve()

function lookup(service: string): Promise<string | null> {
  return new Promise((resolve) => {
    Secret.password_lookup(SCHEMA, { service }, null, (_s, res) => {
      try {
        resolve(Secret.password_lookup_finish(res)?.trim() || null)
      } catch (e) {
        console.error(`${service}: keyring lookup failed`, e)
        resolve(null)
      }
    })
  })
}

export class HttpError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`)
  }
}

const session = new Soup.Session({ timeout: 20, userAgent: "ags-desktop" })

/** GET, or POST when there is a `form`. Rejects with HttpError, or a GLib.Error when the network fails */
export function fetchText(url: string, headers: Record<string, string>, form?: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const msg = Soup.Message.new(form === undefined ? "GET" : "POST", url)
    if (!msg) return reject(new Error("bad url"))
    for (const [name, value] of Object.entries(headers)) msg.get_request_headers().append(name, value)
    msg.get_request_headers().append("Accept", "application/json")
    if (form !== undefined)
      msg.set_request_body_from_bytes("application/x-www-form-urlencoded", new GLib.Bytes(new TextEncoder().encode(form)))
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
