import GLib from "gi://GLib"
import Gio from "gi://Gio"
import GioUnix from "gi://GioUnix"
import Hyprland from "gi://AstalHyprland"
import { Gdk } from "ags/gtk4"
import { createState } from "ags"
import { config } from "./store.ts"
import { appId, groupWindows, MIN_WORKSPACE, type AppInfo, type RawClient } from "./groupModel.ts"
import { cleanName, matchApp } from "../common/appIconModel.ts"
import { composeItems, pushRecent, stableOrder } from "./itemsModel.ts"
import { answersOpening, keepLive, markActive, markUrgent } from "./urgentModel.ts"
import { activeFromEvent, focusedAddress } from "./activeModel.ts"
import type { Action } from "./clickModel.ts"
import { ordered, restoreSet } from "./minimizeModel.ts"
import { beginEffect } from "./Effect.ts"
import { batchStill, capture, dropRecord, keepThumb, minState, moveQuietly, putRecord, syncRecords } from "./minimize.ts"
import { coverageOf, type Box, type Coverage, type MonitorBox } from "./overlapModel.ts"
import type { AppGroup, Item, Win } from "./types.ts"
import { trashCount, watchTrash } from "./trash.ts"
import { hyprDispatch } from "../../service/hypr"
import { answered, opened, sinceOpened } from "../../service/opened"
import { readText, saveText } from "../../service/stateFile"
import { assignTsv, classKeys, loginTargets } from "./assignModel.ts"

// Windows, installed apps and actions → the dock's item list. No UI.

export type WindowInfo = Win & {
  x: number
  y: number
  w: number
  h: number
  floating: boolean
  fullscreen: boolean // maximized too
  covering: boolean // real fullscreen: nothing of the shell shows above it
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
  const text = readText(SESSION) // null: first run
  if (text !== null) {
    const s = JSON.parse(text)
    if (Array.isArray(s.recent)) recent = s.recent.filter((k: unknown) => typeof k === "string")
    if (Array.isArray(s.order)) order = s.order.filter((k: unknown) => typeof k === "string")
  }
} catch {
  // corrupt: start empty
}

const saveSession = () => saveText(SESSION, JSON.stringify({ recent, order }), "dock: session")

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
  if (c.enabled && c.trash) watchTrash()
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
    if (a.shown || pinned.has(k) || keys.has(k)) map.set(k, { name: cleanName(a.name, k) })
  }

  // pinned apps hold their pinned positions in `order`, so unpinning keeps the visual order
  const unpinnedOrder = stableOrder(
    order.filter((k) => !pinned.has(k)),
    groups.filter((g) => !pinned.has(g.key)).map((g) => g.key),
  )
  order = [...c.pinned.filter((k) => keys.has(k)), ...unpinnedOrder]
  for (const k of prevRunning) if (!keys.has(k)) recent = pushRecent(recent, k, c.pinned)
  prevRunning = keys

  // hidden apps have no thumbnails, and a window still on its way has none yet
  const parked = new Map(groups.flatMap((g) => g.windows.filter((w) => w.minimized).map((w) => [w.address, w] as const)))
  const minimized = ordered(minState()).flatMap((a) => (minState()[a].hidden ? [] : (parked.get(a) ?? [])))

  const next = composeItems({
    pinned: c.pinned,
    installed: map,
    groups,
    order: unpinnedOrder,
    recent,
    showRecent: c.showRecent,
    minimized,
    minimizeInto: c.minimizeInto,
    stacks: c.stacks.map((s) => expand(s.path)),
    trash: { enabled: c.trash, full: trashCount.get() > 0 },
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

trashCount.subscribe(recompose)

let last = config.get()
config.subscribe(() => {
  recompose()
  const c = config.get()
  const changed = c.mode !== last.mode || c.enabled !== last.enabled
  last = c
  if (changed) queue() // coverage is only fetched outside "always"; switching the dock off restores the windows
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
      minimized: c.workspace?.name === MIN_WORKSPACE,
      x: c.at?.[0] ?? 0,
      y: c.at?.[1] ?? 0,
      w: c.size?.[0] ?? 0,
      h: c.size?.[1] ?? 0,
      floating: !!c.floating,
      fullscreen: !!c.fullscreen,
      covering: (c.fullscreen ?? 0) >= 2,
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
      syncRecords(raw)
      recompose()
      afterQuery()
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
    const a = addr(args.trim())
    if (answersOpening(a, lastActive || null, sinceOpened())) {
      answered()
      focusWindow(a)
      return
    }
    urgent = markUrgent(urgent, a, lastActive || null)
    queue()
    return
  }
  if (name === "activewindowv2") {
    const a = activeFromEvent(args) // "" on an empty workspace
    if (a === lastActive) return
    lastActive = a
    urgent = markActive(urgent, a)
  }
  // an app's own minimize button
  if (name === "minimized") {
    const [a, on] = args.split(",")
    if (on?.trim() === "1") minimize(addr(a.trim())).catch(console.error)
    else if (raw.some((w) => w.minimized && w.address === addr(a.trim()))) restore([addr(a.trim())]).catch(console.error)
    return
  }
  if (name === "activespecialv2") {
    surfaced = args.split(",")[1] === MIN_WORKSPACE
    if (surfaced) GLib.timeout_add(GLib.PRIORITY_DEFAULT, SURFACE_SETTLE, () => (putAway().catch(console.error), GLib.SOURCE_REMOVE))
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
  opened()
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

/** the dock key of the app these names point to (a media player's desktop entry and name) */
export function appKeyOf(hints: (string | null)[]): string | null {
  const app = matchApp(hints, installed())
  return app && appId(app.id)
}

/** can the app be launched with files? (its Exec line takes %f/%F or %u/%U) */
export function acceptsFiles(key: string): boolean {
  const info = key.startsWith("class:") ? null : GioUnix.DesktopAppInfo.new(`${key}.desktop`)
  return !!info && (info.supports_files() || info.supports_uris())
}

/** a desktop action of the app ("New Window", ...) */
export function launchAction(key: string, action: string) {
  const info = key.startsWith("class:") ? null : GioUnix.DesktopAppInfo.new(`${key}.desktop`)
  if (!info) return
  opened()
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

// ---------- minimize and restore ----------

const busy = new Set<string>() // windows on their way in or out
let surfaced = false // the hidden workspace is on screen
const SURFACE_SETTLE = 60 // showing it focuses its last window first, then the one that was asked for

/** park windows on the hidden workspace; `hidden`: their app was hidden, so they get no thumbnail */
async function park(addresses: string[], hidden: boolean): Promise<boolean> {
  // off: nothing could bring them back. A window the dock can't group would never get an item
  if (!config.get().enabled) return false
  const grouped = new Set(items.get().flatMap((i) => (i.kind === "app" ? i.app.windows.map((w) => w.address) : [])))
  const list = raw.filter((w) => addresses.includes(w.address) && !w.minimized && !busy.has(w.address) && grouped.has(w.address))
  if (!list.length) return false
  list.forEach((w) => busy.add(w.address))
  // one window only: several would need as many overlays
  const fx = list.length === 1 ? effectFor("minimize", list[0].address, hidden) : null
  try {
    // an effect has the window's picture already
    const drawn = !!(await fx?.cover())
    const shots = hidden || drawn ? [] : await Promise.all(list.map((w) => capture(w.address, w.stableId)))
    // the record is saved before the window goes, so a crash in between loses nothing
    for (const w of list) putRecord(w.address, w.workspaceId, hidden)
    shots.forEach((make) => make())
    if (drawn && !hidden) keepThumb(list[0].address, (path, max) => fx!.thumbnail(path, max)).catch(console.error)
    await moveQuietly(list, MIN_WORKSPACE)
    await refresh()
    for (const w of list) if (!raw.some((r) => r.address === w.address && r.minimized)) dropRecord(w.address)
    const gone = raw.some((r) => r.minimized && list.some((w) => w.address === r.address))
    if (gone) fx?.pourAway()
    else fx?.cancel()
    return gone
  } catch (e) {
    fx?.cancel()
    throw e
  } finally {
    list.forEach((w) => busy.delete(w.address))
  }
}

/** the genie or scale effect for one window's way into the dock or out of it, if there is to be one */
function effectFor(dir: "minimize" | "restore", address: string, hidden: boolean, workspace?: string) {
  const window = raw.find((w) => w.address === address)
  const app = items.get().find((i) => i.kind === "app" && i.app.windows.some((w) => w.address === address))
  if (!window || !app) return null
  // a hidden app's windows have no thumbnail of their own: they go into the app's icon
  const veil = !hidden && config.get().minimizeInto === "dock"
  return beginEffect(dir, { address, stableId: window.stableId, key: veil ? `min:${address}` : app.key, veil }, workspace)
}

export const minimize = (address: string) => park([addr(address)], false)

export const hideApp = (key: string) => park((group(key)?.windows ?? []).map((w) => w.address), true)

/** bring windows back; the first one takes focus (`still`: without the cursor warping to it) */
export async function restore(
  addresses: string[],
  opts: { to?: "current" | "origin"; focus?: boolean; still?: boolean; effect?: boolean } = {},
) {
  const list = addresses.map(addr).filter((a) => !busy.has(a) && raw.some((w) => w.address === a && w.minimized))
  if (!list.length) return
  const here = hypr.focusedWorkspace
  const current = !here ? "1" : here.id > 0 ? String(here.id) : `name:${here.name}`
  const to = opts.to ?? config.get().restoreTo
  const targets = new Map<string, string[]>()
  for (const a of list) {
    const origin = minState()[a]?.origin ?? 0
    const ws = to === "origin" && origin > 0 ? String(origin) : current // 0 or special: not a place to go back to
    targets.set(ws, [...(targets.get(ws) ?? []), a])
  }
  list.forEach((a) => busy.add(a))
  // the window that takes focus goes last, so its workspace is the one left on screen
  const first = opts.focus === false ? undefined : list[0]
  const [ws] = targets.keys()
  const fx = list.length === 1 && first && opts.effect !== false ? effectFor("restore", first, !!minState()[first]?.hidden, ws) : null
  try {
    await fx?.cover()
    const moves = [...targets].sort(([, a]) => (first && a.includes(first) ? 1 : -1))
    for (const [ws, group] of moves)
      await moveQuietly(group.map((address) => ({ address })), ws, first && group.includes(first) ? first : undefined, opts.still, fx?.hide())
    fx?.pourOut().catch(console.error) // it looks for the window itself: the re-query needn't delay it
    await refresh()
    for (const a of list) if (!raw.some((w) => w.address === a && w.minimized)) dropRecord(a)
    if (raw.some((w) => w.address === first && w.minimized)) fx?.cancel()
  } catch (e) {
    fx?.cancel()
    throw e
  } finally {
    list.forEach((a) => busy.delete(a))
  }
}

/** the window minimized last, with the rest of its app if that was hidden */
export function restoreNewest(): boolean {
  const newest = ordered(minState()).pop()
  const app = items.get().flatMap((i) => (i.kind === "app" && i.app.windows.some((w) => w.address === newest) ? [i.app] : []))[0]
  if (!newest || !app) return false
  run({ type: "restore", address: newest }, app)
  return true
}

/** no dock, no way back: switched off, every window goes back where it was */
function afterQuery() {
  if (config.get().enabled) return
  const parked = raw.filter((w) => w.minimized).map((w) => w.address)
  if (parked.length) restore(parked, { to: "origin", focus: false }).catch(console.error)
}

/**
 * Something focused a parked window (a notification, the app itself), and Hyprland answered by showing
 * the whole hidden workspace: restore just that window, whose focus puts the workspace away again.
 */
async function putAway() {
  await refresh()
  if (!surfaced || busy.size) return // a restore under way ends with the workspace hidden
  await restore([lastActive], { effect: false }) // it is on screen already
  if (surfaced) await hyprDispatch('hl.dsp.workspace.toggle_special("dockmin")', ["togglespecialworkspace", "dockmin"])
}

/** move the app's windows to the workspace in focus; none of them takes focus */
export function gatherApp(key: string) {
  const ws = hypr.focusedWorkspace?.id
  if (ws === undefined) return
  const windows = group(key)?.windows ?? []
  const parked = windows.filter((w) => w.minimized).map((w) => w.address)
  if (parked.length) restore(parked, { to: "current", focus: false }).catch(console.error)
  for (const w of windows) {
    if (w.workspaceId === ws || w.minimized) continue
    const a = addr(w.address)
    hyprDispatch(`hl.dsp.window.move({ window = "address:${a}", workspace = "${ws}", follow = false })`, ["movetoworkspacesilent", `${ws},address:${a}`])
  }
}

/**
 * Focus a window the user picked in the dock. Hyprland would warp the cursor to it; here it stays where
 * it is: the user's hand is on the dock, and scroll cycling must stay over it between two steps.
 */
export function focusWindow(address: string) {
  const a = addr(address)
  if (raw.some((w) => w.address === a && w.minimized)) restore([a], { still: true }).catch(console.error)
  else batchStill([`dispatch hl.dsp.focus({ window = "address:${a}" })`]).catch(console.error)
}

export function closeWindow(address: string) {
  const a = addr(address)
  hyprDispatch(`hl.dsp.window.close({ window = "address:${a}" })`, ["closewindow", `address:${a}`])
}

export const closeApp = (key: string) => (group(key)?.windows ?? []).forEach((w) => closeWindow(w.address))

export function killApp(key: string) {
  for (const w of group(key)?.windows ?? []) {
    const a = addr(w.address)
    hyprDispatch(`hl.dsp.window.kill({ window = "address:${a}" })`, ["killwindow", `address:${a}`])
  }
}

export function run(action: Action, app: AppGroup) {
  if (action.type === "launch") launch(app.key, { newWindow: app.windows.length > 0 })
  else if (action.type === "focus") focusWindow(action.address)
  else if (action.type === "minimize") minimize(action.address).catch(console.error)
  else if (action.type === "restore")
    restore(restoreSet(minState(), app.windows.map((w) => w.address), action.address), { still: true }).catch(console.error)
}

// ---------- workspace assignment and login items ----------

const ASSIGN = `${GLib.get_user_state_dir()}/ags/dock-assign.tsv`
let assignText = readText(ASSIGN) ?? ""

// hypr/conf/dock.lua reads the file as each window opens
function saveAssign() {
  const text = assignTsv(config.get().assign)
  if (text !== assignText && saveText(ASSIGN, text, "dock: assign")) assignText = text
}
config.subscribe(saveAssign)
saveAssign()

/** the window classes "Assign to Workspace" sets for `key` */
export function classesOf(key: string): string[] {
  const own = new Set(group(key)?.windows.map((w) => w.address))
  const wmClass = installed().find((a) => appId(a.id) === key)?.wmClass ?? null
  return classKeys(key, windows.get().filter((w) => own.has(w.address)).map((w) => w.class), wmClass)
}

// once per session, not per shell start: the marker goes in first, so a restart can't launch twice
function openLoginItems() {
  const marker = `${GLib.get_user_runtime_dir()}/ags-dock-login`
  if (GLib.file_test(marker, GLib.FileTest.EXISTS) || !saveText(marker, "", "dock: login")) return
  refresh().then(() => {
    const running = new Set(items.get().flatMap((i) => (i.kind === "app" && i.app.windows.length ? [i.key] : [])))
    for (const key of loginTargets(config.get().openAtLogin, running, isInstalled)) launch(key)
  })
}
openLoginItems()
