import Gio from "gi://Gio"
import GLib from "gi://GLib"
import AstalNotifd from "gi://AstalNotifd"
import { createState } from "ags"
import { activeAddress, appKeyOf, items } from "./service.ts"
import { composeBadges, entryKey, isOwn, mergeEntry, unseen, type Badge, type Entry, type Note } from "./badgeModel.ts"

// Where badges and progress come from: the Unity LauncherEntry signal and the notification daemon.
// Recomputed when one of them speaks or the windows or focus change; nothing polls.

const [badges, setBadges] = createState<Record<string, Badge>>({})
export { badges }

const seconds = () => Math.floor(GLib.get_real_time() / 1e6) // the unit of Notification.time
const since = seconds()

const entries = new Map<string, Entry>() // by lower-cased entry key
const seen: Record<string, number> = {} // app key → when a window of it last had focus
let read = new Set<number>() // notification ids that were there when it did
let running = new Set<string>() // lower-cased keys of the apps with windows
const keys = new Map<string, string>() // notification hints → app key
let sig = "{}"
let started = false

function keyOf(n: AstalNotifd.Notification): string | null {
  const hints = `${n.desktopEntry}\n${n.appName}`
  const key = keys.get(hints) ?? appKeyOf([n.desktopEntry, n.appName])
  if (key) keys.set(hints, key)
  return key
}

const notes = (): (Note & { id: number })[] =>
  AstalNotifd.get_default().notifications.flatMap((n) => {
    const key = isOwn(n.appName ?? "") ? null : keyOf(n)
    return key ? [{ key, time: n.time, id: n.id }] : []
  })

function recompute() {
  const apps = items.get().flatMap((i) => (i.kind === "app" ? [i.app] : []))
  const open = new Set(apps.filter((a) => a.windows.length).map((a) => a.key.toLowerCase()))
  for (const k of running) if (!open.has(k)) entries.delete(k)
  running = open

  const active = activeAddress.get()
  const focused = apps.find((a) => a.windows.some((w) => w.address === active))?.key ?? null
  const list = notes()
  if (focused) {
    seen[focused] = seconds()
    for (const n of list) if (n.key === focused) read.add(n.id)
  }
  read = new Set(list.filter((n) => read.has(n.id)).map((n) => n.id))

  const next = composeBadges(apps.map((a) => a.key), entries, unseen(list, seen, read, since), focused)
  const s = JSON.stringify(next)
  if (s === sig) return
  sig = s
  setBadges(next)
}

/** follow both sources from now on; calling it again does nothing */
export function watchBadges() {
  if (started) return
  started = true
  const notifd = AstalNotifd.get_default() // the daemon the toasts use, never a second one
  // whatever it already holds (kept across a restart) has been seen
  for (const n of notifd.notifications) read.add(n.id)
  notifd.connect("notified", recompute)
  notifd.connect("resolved", recompute)
  Gio.DBus.session.signal_subscribe(null, "com.canonical.Unity.LauncherEntry", "Update", null, null, Gio.DBusSignalFlags.NONE, (_c, _sender, _path, _iface, _signal, params) => {
    const [uri, props] = params.recursiveUnpack() as [string, Record<string, unknown>]
    const key = entryKey(uri).toLowerCase()
    entries.set(key, mergeEntry(entries.get(key), props))
    recompute()
  })
  items.subscribe(recompute)
  activeAddress.subscribe(recompute)
  recompute()
}
