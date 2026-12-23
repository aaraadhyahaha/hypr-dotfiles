import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalWp from "gi://AstalWp?version=0.1"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { appKeyOf, items, windows } from "./service.ts"
import { TIMING } from "./configModel.ts"
import { ancestors, fired, hintsOf, hold, IDLE, isShell, matchStream, muteNext, pidOf, ppidOfStat, soundOf, type Hold, type Sound, type StreamState } from "./audioModel.ts"

// Which apps make sound, from WirePlumber's playback streams. Signals only; no volume is read.

const [audio, setAudio] = createState<Record<string, Sound>>({})
export { audio }

type Stream = AstalWp.Stream
type Entry = {
  stream: Stream
  handlers: number[]
  // set once, when the stream's properties have been read
  found?: { byName: string | null; chain: number[]; state: number }
}

const self = new Gio.Credentials().get_unix_pid()
const entries = new Map<Stream, Entry>()
const holds = new Map<string, Hold & { timer: number }>()
let byApp = new Map<string, Stream[]>()
let sig = "{}"
let asked = false
let started = false

const parentOf = (pid: number) => {
  try {
    return ppidOfStat(new TextDecoder().decode(GLib.file_get_contents(`/proc/${pid}/stat`)[1]))
  } catch {
    return null // it has exited
  }
}

// AstalWp reports a state only once it changes (0 until then): the snapshot's stands in
const stateOf = (e: Entry): StreamState => ({ running: ((e.stream.state as number) || e.found!.state) === AstalWp.NodeState.RUNNING, muted: e.stream.mute })

/**
 * The node's state and the client's properties (its pid and binary) are not on AstalWp's stream:
 * one pw-dump for all the streams that have just appeared.
 */
function identify() {
  if (asked) return
  asked = true
  GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
    asked = false
    const fresh = [...entries.values()].filter((e) => !e.found)
    execAsync(["pw-dump"])
      .then((out) => JSON.parse(out) as any[])
      .catch((e) => (console.error("dock: pw-dump failed", e), [] as any[]))
      .then((dump) => {
        const byId = new Map<number, any>(dump.map((o) => [o.id, o]))
        const states: Record<string, number> = { suspended: AstalWp.NodeState.SUSPENDED, idle: AstalWp.NodeState.IDLE, running: AstalWp.NodeState.RUNNING }
        for (const e of fresh) {
          if (entries.get(e.stream) !== e) continue // gone meanwhile
          const node = byId.get(e.stream.id)?.info
          const client = byId.get(node?.props?.["client.id"])?.info?.props ?? {}
          const props = { ...client, ...node?.props }
          if (!node) props["application.name"] = e.stream.get_pw_property("application.name")
          const pid = pidOf(props)
          const own = isShell(props, pid, self)
          e.found = { byName: own ? null : appKeyOf(hintsOf(props)), chain: own ? [] : ancestors(pid, parentOf), state: states[node?.state] ?? 0 }
        }
        recompute()
      })
    return GLib.SOURCE_REMOVE
  })
}

/** the streams by dock app */
function assign() {
  const pids = new Map(windows.get().map((w) => [w.address, w.pid]))
  const byPid = new Map<number, Set<string>>()
  for (const i of items.get()) {
    if (i.kind !== "app") continue
    for (const w of i.app.windows) {
      const pid = pids.get(w.address)
      if (!pid) continue
      const keys = byPid.get(pid) ?? new Set<string>()
      byPid.set(pid, keys.add(i.key))
    }
  }
  byApp = new Map()
  for (const e of entries.values()) {
    const key = e.found && matchStream(e.found.byName, e.found.chain, byPid, self)
    if (key) byApp.set(key, [...(byApp.get(key) ?? []), e.stream])
  }
}

const statesOf = (key: string) => (byApp.get(key) ?? []).map((s) => stateOf(entries.get(s)!))

function publish() {
  const next: Record<string, Sound> = {}
  for (const [key, h] of holds) if (h.shown) next[key] = h.shown
  const s = JSON.stringify(next)
  if (s === sig) return
  sig = s
  setAudio(next)
}

function apply(key: string, next: Hold) {
  const h = holds.get(key) ?? { ...IDLE, timer: 0 }
  if (next.wait !== h.wait) {
    if (h.timer) GLib.source_remove(h.timer)
    h.timer = next.wait
      ? GLib.timeout_add(GLib.PRIORITY_DEFAULT, next.wait === "show" ? TIMING.audioShow : TIMING.audioHide, () => {
          const now = holds.get(key)!
          now.timer = 0
          apply(key, fired(now, soundOf(statesOf(key))))
          publish()
          return GLib.SOURCE_REMOVE
        })
      : 0
  }
  h.shown = next.shown
  h.wait = next.wait
  if (h.shown || h.wait) holds.set(key, h)
  else holds.delete(key)
}

function recompute() {
  assign()
  for (const key of new Set([...holds.keys(), ...byApp.keys()])) {
    const states = statesOf(key)
    apply(key, hold(holds.get(key) ?? IDLE, soundOf(states), states.length))
  }
  publish()
}

function add(stream: Stream) {
  if (stream.mediaClass !== AstalWp.MediaClass.STREAM_OUTPUT_AUDIO || entries.has(stream)) return
  entries.set(stream, { stream, handlers: [stream.connect("notify::state", recompute), stream.connect("notify::mute", recompute)] })
  identify()
}

function remove(stream: Stream) {
  const e = entries.get(stream)
  if (!e) return
  for (const id of e.handlers) stream.disconnect(id)
  entries.delete(stream)
  recompute()
}

/** whether the app has streams, and whether all of them are muted */
export function streamsOf(key: string): { muted: boolean } | null {
  const states = statesOf(key)
  return states.length ? { muted: !muteNext(states) } : null
}

/** mute all of the app's streams, or unmute them if all are muted */
export function toggleMute(key: string) {
  const mute = muteNext(statesOf(key))
  for (const s of byApp.get(key) ?? []) s.set_mute(mute)
}

/** follow the streams from now on; calling it again does nothing. Without WirePlumber none ever appear */
export function watchAudio() {
  if (started) return
  started = true
  const wp = AstalWp.get_default()?.audio
  if (!wp) return
  wp.connect("stream-added", (_a: unknown, s: Stream) => add(s))
  wp.connect("stream-removed", (_a: unknown, s: Stream) => remove(s))
  for (const s of wp.streams ?? []) add(s)
  items.subscribe(recompute)
  windows.subscribe(recompute)
}
