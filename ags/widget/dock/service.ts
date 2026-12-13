import GLib from "gi://GLib"
import Gio from "gi://Gio"
import GioUnix from "gi://GioUnix"
import Hyprland from "gi://AstalHyprland"
import { Gdk } from "ags/gtk4"
import { createState } from "ags"
import { config } from "./store.ts"
import { appId, groupWindows, type AppInfo, type RawClient } from "./groupModel.ts"
import { composeItems, pushRecent, stableOrder } from "./itemsModel.ts"
import { keepLive, markActive, markUrgent } from "./urgentModel.ts"
import { activeFromEvent, focusedAddress } from "./activeModel.ts"
import type { Action } from "./clickModel.ts"
import { coverageOf, type Box, type Coverage, type MonitorBox } from "./overlapModel.ts"
import type { AppGroup, Item, Win } from "./types.ts"
import { execAsync } from "ags/process"
import { hyprDispatch } from "../../service/hypr"

// Windows, installed apps and actions → the dock's item list. No UI.

export type WindowInfo = Win & {
  x: number
  y: number
  w: number
  h: number
  floating: boolean
  fullscreen: boolean
  stableId: string
  pid: number
  class: string
  monitor: number
}

const hypr = Hyprland.get_default()
const SESSION = `${GLib.getenv("XDG_RUNTIME_DIR") ?? GLib.get_tmp_dir()}/ags-dock-session.json`
const addr = (a: string) => (a.startsWith("0x") ? a : `0x${a}`)

const [items, setItems] = createState<Item[]>([])
const [windows, setWindows] = createState<WindowInfo[]>([])
const [activeAddress, setActive] = createState<string | null>(null)
export { items, windows, activeAddress }

// What covers each monitor (by connector name), for the dock's dodge mode. Only fetched when
// the mode needs it.
const [coverage, setCoverage] = createState<Record<string, Coverage>>({})
export { coverage }

// ---------- installed apps ----------

type Installed = AppInfo & { shown: boolean }
let apps: Installed[] | null = null

function installed(): Installed[] {
  apps ??= Gio.AppInfo.get_all().map((a) => {
    const info = a as unknown as { get_startup_wm_class?(): string | null }
    return {
      id: a.get_id() ?? "",
      name: a.get_name(),
      wmClass: info.get_startup_wm_class?.() ?? null,
      exec: a.get_executable(),
      shown: a.should_show(),
    }
  })
  return apps
}

Gio.AppInfoMonitor.get().connect("changed", () => {
  apps = null
  recompose()
})

// ---------- session (survives AGS restarts, not reboots) ----------

let recent: string[] = []
let order: string[] = []
let prevRunning = new Set<string>()

try {
  const [ok, bytes] = GLib.file_get_contents(SESSION)
  if (ok) {
    const s = JSON.parse(new TextDecoder().decode(bytes))
    if (Array.isArray(s.recent)) recent = s.recent.filter((k: unknown) => typeof k === "string")
    if (Array.isArray(s.order)) order = s.order.filter((k: unknown) => typeof k === "string")
  }
} catch {
  // first run
}

function saveSession() {
  try {
    GLib.file_set_contents(SESSION, new TextEncoder().encode(JSON.stringify({ recent, order })))
  } catch (e) {
    console.error("dock: session save failed", e)
  }
}

// ---------- compose ----------

let raw: WindowInfo[] = []
let urgent = new Set<string>() // addresses; see urgentModel.ts
let itemsSig = ""
let windowsSig = ""
let sessionSig = ""
// the window that has focus right now ("" on an empty workspace), from `activewindowv2`
let lastActive = hypr.focusedClient?.address ? addr(hypr.focusedClient.address) : ""

const expand = (p: string) => (p === "~" || p.startsWith("~/") ? GLib.get_home_dir() + p.slice(1) : p)

function recompose() {
  const c = config.get()
  const list = installed()

  const clients: RawClient[] = raw.map((w) => ({
    address: w.address,
    class: w.class,
    initialClass: w.class,
    title: w.title,
    workspaceName: w.workspace,
    workspaceId: w.workspaceId,
    focusHistory: w.focusHistory,
    mapped: true,
  }))
  const groups = groupWindows(clients, list, urgent)
  const keys = new Set(groups.map((g) => g.key))
  const pinned = new Set(c.pinned)
  const map = new Map<string, { name: string }>()
  for (const a of list) {
    const k = appId(a.id)
    if (a.shown || pinned.has(k) || keys.has(k)) map.set(k, { name: a.name })
  }

  // pinned apps hold their pinned positions in `order`, so unpinning keeps the visual order
  const unpinnedOrder = stableOrder(
    order.filter((k) => !pinned.has(k)),
    groups.filter((g) => !pinned.has(g.key)).map((g) => g.key),
  )
  order = [...c.pinned.filter((k) => keys.has(k)), ...unpinnedOrder]
  for (const k of prevRunning) if (!keys.has(k)) recent = pushRecent(recent, k, c.pinned)
  prevRunning = keys

  const next = composeItems({
    pinned: c.pinned,
    installed: map,
    groups,
    order: unpinnedOrder,
    recent,
    showRecent: c.showRecent,
    minimized: [],
    minimizeInto: c.minimizeInto,
    stacks: c.stacks.map((s) => expand(s.path)),
    trash: { enabled: c.trash, full: false }, // T15 fills it
  })

  const sSig = JSON.stringify({ recent, order })
  if (sSig !== sessionSig) {
    sessionSig = sSig
    saveSession()
  }
  const iSig = JSON.stringify(next)
  if (iSig !== itemsSig) {
    itemsSig = iSig
    setItems(next)
  }
  const wSig = JSON.stringify(raw)
  if (wSig !== windowsSig) {
    windowsSig = wSig
    setWindows(raw)
  }
  // not `focusHistory === 0`: that stays on the last client after focus moves to an empty workspace
  const active = focusedAddress(raw, lastActive || null)
  if (active !== activeAddress.get()) setActive(active)
}

let lastMode = config.get().mode
config.subscribe(() => {
  recompose()
  if (config.get().mode === lastMode) return
  lastMode = config.get().mode
  queue() // coverage is only fetched outside "always"
})

// ---------- windows ----------

function parse(text: string): { list: WindowInfo[]; boxes: Box[] } {
  const clients = (JSON.parse(text) as Record<string, any>[]).filter((c) => c.mapped)
  // 0 none, 1 maximized, 2 fullscreen: only a real fullscreen window takes the whole screen
  const boxes = clients.map((c) => ({
    workspaceId: c.workspace?.id ?? 0,
    x: c.at?.[0] ?? 0,
    y: c.at?.[1] ?? 0,
    w: c.size?.[0] ?? 0,
    h: c.size?.[1] ?? 0,
    fullscreen: (c.fullscreen ?? 0) >= 2,
  }))
  const list = clients
    .map((c) => ({
      address: c.address,
      appKey: "",
      title: c.title ?? "",
      workspace: c.workspace?.name ?? "",
      workspaceId: c.workspace?.id ?? 0,
      focusHistory: c.focusHistoryID ?? -1,
      urgent: false,
      minimized: false,
      x: c.at?.[0] ?? 0,
      y: c.at?.[1] ?? 0,
      w: c.size?.[0] ?? 0,
      h: c.size?.[1] ?? 0,
      floating: !!c.floating,
      fullscreen: !!c.fullscreen,
      stableId: c.stableId ?? "",
      pid: c.pid ?? 0,
      class: c.class || c.initialClass || "",
      monitor: c.monitor ?? 0,
    }))
  return { list, boxes }
}

let coverageSig = ""
function publishCoverage(boxes: Box[], monitorsJson: string) {
  const monitors: MonitorBox[] = (JSON.parse(monitorsJson) as Record<string, any>[]).map((m) => ({
    name: m.name,
    workspaceId: m.activeWorkspace?.id ?? 0,
    specialId: m.specialWorkspace?.id ?? 0,
  }))
  const next = coverageOf(boxes, monitors)
  const sig = JSON.stringify(next)
  if (sig === coverageSig) return
  coverageSig = sig
  setCoverage(next)
}

let inFlight = false
let again = false
let queued = 0
let waiters: (() => void)[] = []

function query() {
  if (inFlight) {
    again = true
    return
  }
  inFlight = true
  const done = () => {
    inFlight = false
    if (again) {
      again = false
      query()
      return
    }
    const w = waiters
    waiters = []
    w.forEach((f) => f())
  }
  hypr.message_async("j/clients", (_h, res) => {
    try {
      const parsed = parse(hypr.message_finish(res))
      raw = parsed.list
      const live = new Set(raw.map((w) => w.address))
      urgent = keepLive(urgent, live)
      recompose()
      if (config.get().mode !== "always") {
        // the dock is the only consumer; a second ~3ms query keeps the two views consistent
        hypr.message_async("j/monitors", (_m, r2) => {
          try {
            publishCoverage(parsed.boxes, hypr.message_finish(r2))
          } catch (e) {
            console.error("dock: monitor query failed", e)
          }
          done()
        })
        return
      }
    } catch (e) {
      console.error("dock: client query failed", e)
    }
    done()
  })
}

/** one fresh `j/clients` query; resolves once `windows` and `items` reflect it */
export function refresh(): Promise<void> {
  return new Promise((resolve) => {
    waiters.push(resolve)
    query()
  })
}

// one query per burst of events
function queue() {
  if (queued) return
  queued = GLib.idle_add(GLib.PRIORITY_DEFAULT_IDLE, () => {
    queued = 0
    query()
    return GLib.SOURCE_REMOVE
  })
}

const EVENTS = new Set([
  "openwindow",
  "closewindow",
  "movewindowv2",
  "activewindowv2",
  "changefloatingmode",
  "fullscreen",
  "activespecialv2",
  "monitoradded",
  "monitorremoved",
])

hypr.connect("client-added", queue)
hypr.connect("client-removed", queue)
hypr.connect("client-moved", queue)
hypr.connect("notify::focused-client", queue)
hypr.connect("notify::focused-workspace", queue)
// Hyprland repeats activewindowv2 on every title change: only a new address counts
hypr.connect("event", (_h, name: string, args: string) => {
  // the one source of urgency: the raw event carries the address even when the typed signal's client is null
  if (name === "urgent") {
    urgent = markUrgent(urgent, addr(args.trim()), lastActive || null)
    queue()
    return
  }
  if (name === "activewindowv2") {
    const a = activeFromEvent(args) // "" on an empty workspace
    if (a === lastActive) return
    lastActive = a
    urgent = markActive(urgent, a)
  }
  if (EVENTS.has(name)) queue()
})
queue()

// ---------- actions ----------

const group = (key: string): AppGroup | undefined =>
  items.get().flatMap((i) => (i.kind === "app" && i.key === key ? [i.app] : []))[0]

const launchHandlers = new Set<(key: string) => void>()
export function onLaunch(f: (key: string) => void): () => void {
  launchHandlers.add(f)
  return () => launchHandlers.delete(f)
}

export function launch(key: string, opts: { newWindow?: boolean; files?: Gio.File[] } = {}) {
  if (key.startsWith("class:")) return
  const info = GioUnix.DesktopAppInfo.new(`${key}.desktop`)
  if (!info) return
  try {
    if (opts.newWindow && info.list_actions().includes("new-window")) info.launch_action("new-window", null)
    else info.launch(opts.files ?? [], Gdk.Display.get_default()?.get_app_launch_context() ?? null)
  } catch (e) {
    console.error(`dock: launching ${key} failed`, e)
    return
  }
  for (const f of launchHandlers) f(key)
}

/** is there a desktop entry for `key`? */
export const isInstalled = (key: string) => !key.startsWith("class:") && GioUnix.DesktopAppInfo.new(`${key}.desktop`) !== null

/** can the app be launched with files? (its Exec line takes %f/%F or %u/%U) */
export function acceptsFiles(key: string): boolean {
  const info = key.startsWith("class:") ? null : GioUnix.DesktopAppInfo.new(`${key}.desktop`)
  return !!info && (info.supports_files() || info.supports_uris())
}

/** a desktop action of the app ("New Window", ...) */
export function launchAction(key: string, action: string) {
  const info = key.startsWith("class:") ? null : GioUnix.DesktopAppInfo.new(`${key}.desktop`)
  if (!info) return
  try {
    info.launch_action(action, Gdk.Display.get_default()?.get_app_launch_context() ?? null)
  } catch (e) {
    console.error(`dock: action ${action} of ${key} failed`, e)
    return
  }
  for (const f of launchHandlers) f(key)
}

/** the app's desktop actions: [id, display name] */
export function actionsOf(key: string): [string, string][] {
  const info = key.startsWith("class:") ? null : GioUnix.DesktopAppInfo.new(`${key}.desktop`)
  return (info?.list_actions() ?? []).map((a) => [a, info!.get_action_name(a)])
}

/** move the app's windows to the workspace in focus; none of them takes focus */
export function gatherApp(key: string) {
  const ws = hypr.focusedWorkspace?.id
  if (ws === undefined) return
  for (const w of group(key)?.windows ?? []) {
    if (w.workspaceId === ws) continue
    const a = addr(w.address)
    hyprDispatch(`hl.dsp.window.move({ window = "address:${a}", workspace = "${ws}", follow = false })`, ["movetoworkspacesilent", `${ws},address:${a}`])
  }
}

/**
 * Hyprland warps the cursor to a window it focuses. `still` keeps it where it is (scroll cycling
 * must stay over the dock between two steps): warping is switched off for that one dispatch only,
 * unless the user's config already has it off. Warping it back afterwards does not work: the
 * compositor keeps sending scroll to the window under the new position until the next motion.
 */
export function focusWindow(address: string, still = false) {
  const a = addr(address)
  if (still) {
    const focus = `hl.dsp.focus({ window = "address:${a}" })`
    const set = (on: boolean) => `eval hl.config({ cursor = { no_warps = ${on} } })`
    execAsync(["hyprctl", "getoption", "cursor:no_warps", "-j"])
      .then((out) => {
        if (JSON.parse(out).bool) return execAsync(["hyprctl", "dispatch", focus])
        return execAsync(["hyprctl", "--batch", `${set(true)} ; dispatch ${focus} ; ${set(false)}`])
      })
      .catch(console.error)
    return
  }
  hyprDispatch(`hl.dsp.focus({ window = "address:${a}" })`, ["focuswindow", `address:${a}`])
}

export function closeApp(key: string) {
  for (const w of group(key)?.windows ?? []) {
    const a = addr(w.address)
    hyprDispatch(`hl.dsp.window.close({ window = "address:${a}" })`, ["closewindow", `address:${a}`])
  }
}

export function killApp(key: string) {
  for (const w of group(key)?.windows ?? []) {
    const a = addr(w.address)
    hyprDispatch(`hl.dsp.window.kill({ window = "address:${a}" })`, ["killwindow", `address:${a}`])
  }
}

export function run(action: Action, app: AppGroup) {
  if (action.type === "launch") launch(app.key, { newWindow: app.windows.length > 0 })
  else if (action.type === "focus") focusWindow(action.address)
  else if (action.type === "restore" || action.type === "minimize") console.log("dock: T13")
}
