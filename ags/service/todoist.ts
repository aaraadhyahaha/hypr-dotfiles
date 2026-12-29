import GLib from "gi://GLib"
import { createState, type Accessor } from "ags"
import { execAsync } from "ags/process"
import { opened } from "./opened"
import { fetchText, HttpError, secret } from "./remote"
import { byDue, parseFilters, parsePage, splitQuery, without, type Group, type SavedFilter, type TodoistTask } from "./todoistModel"

// Open Todoist tasks by filter, for the desktop's Todoist widgets. It lists tasks and saved filters, and the one
// thing it changes is completing a task the user ticked (`tick`). The API token is in the keyring (`scripts/todoist-login.sh`).
// Each filter on screen is read on its own, every 2 minutes and when the desktop shows again.

export type TodoistProblem = "locked" | "no-token" | "auth" | "query" | "offline" | "error" | null
/** `groups` is null until the first answer, and keeps the last good one when a later read fails */
export type Feed = { groups: Group[] | null; problem: TodoistProblem }

const API = "https://api.todoist.com/api/v1"
const EVERY_S = 120
const SETTLED_S = 10 // the desktop shows again: anything older than this is read again
const PAGE = 200 // the API's most
const UNDO_MS = 2500 // a ticked task can be taken back for this long: only then is Todoist told
const TWICE_MS = 400 // a double click is one tick, not a tick and an undo
const FAILED_MS = 8000 // how long a row says it wasn't saved

const [savedFilters, setSavedFilters] = createState<SavedFilter[]>([])
export { savedFilters }

let token: string | null = null
let asked = false // for the saved filters

async function call(path: string, form?: string): Promise<string> {
  return fetchText(`${API}${path}`, { Authorization: `Bearer ${token}` }, form)
}

async function tasksOf(query: string): Promise<TodoistTask[]> {
  const all: TodoistTask[] = []
  let next: string | null = null
  do {
    const cursor: string = next ? `&cursor=${encodeURIComponent(next)}` : ""
    const page = parsePage(await call(`/tasks/filter?limit=${PAGE}&query=${encodeURIComponent(query)}${cursor}`))
    if (!page) throw new Error("unreadable tasks")
    all.push(...page.tasks)
    next = page.next
  } while (next)
  return byDue(all)
}

function problemOf(e: unknown): TodoistProblem {
  if (e instanceof HttpError) {
    if (e.status === 401 || e.status === 403) {
      token = null // read the keyring again next time: signing in again replaces it
      return "auth"
    }
    if (e.status === 400) return "query"
    console.error("todoist:", e.message)
    return "error"
  }
  if (e instanceof GLib.Error) return "offline"
  console.error("todoist: refresh failed", e)
  return "error"
}

type Entry = { feed: Feed; at: number; running: boolean; again: boolean; watchers: Set<(f: Feed) => void> }
const entries = new Map<string, Entry>()
const now = () => GLib.get_monotonic_time() / 1e6

async function refresh(query: string, olderThan: number) {
  const e = entries.get(query)
  if (!e || now() - e.at < olderThan) return
  if (e.running) {
    if (!olderThan) e.again = true // what is being read may be from before the change
    return
  }
  e.running = true
  let feed: Feed
  try {
    token ??= await secret("todoist", () => show(e, { ...e.feed, problem: "locked" }))
    if (e.feed.problem === "locked") show(e, { ...e.feed, problem: null }) // open now: the tasks are on their way
    if (!token) feed = { groups: e.feed.groups, problem: "no-token" }
    else {
      const parts = splitQuery(query)
      const lists = await Promise.all(parts.map(tasksOf))
      feed = { groups: parts.map((q, i) => ({ query: q, tasks: lists[i] })), problem: null }
      if (!asked) refreshFilters() // so the first "Edit Widget…" has them
    }
  } catch (err) {
    feed = { groups: e.feed.groups, problem: problemOf(err) }
  }
  e.running = false
  if (e.again) {
    e.again = false
    e.at = -Infinity
    return refresh(query, 0)
  }
  e.at = now()
  show(e, feed)
}

function show(e: Entry, feed: Feed) {
  e.feed = feed
  e.watchers.forEach((w) => w(feed))
}

/** calls `watcher` now and whenever this filter's tasks were read again. Returns how to stop */
export function watchFilter(query: string, live: Accessor<boolean>, watcher: (f: Feed) => void): () => void {
  const e: Entry = entries.get(query) ?? { feed: { groups: null, problem: null }, at: -Infinity, running: false, again: false, watchers: new Set() }
  entries.set(query, e)
  e.watchers.add(watcher)
  watcher(e.feed)
  refresh(query, SETTLED_S)
  const timer = GLib.timeout_add_seconds(GLib.PRIORITY_LOW, EVERY_S, () => {
    if (live.get()) refresh(query, SETTLED_S)
    return GLib.SOURCE_CONTINUE
  })
  const unsub = live.subscribe(() => void (live.get() && refresh(query, SETTLED_S)))
  return () => {
    GLib.source_remove(timer)
    unsub()
    e.watchers.delete(watcher)
    if (!e.watchers.size && entries.get(query) === e) entries.delete(query)
  }
}

// ── completing ──────────────────────────────────────────────────────────────

/** waiting: ticked, can be taken back. sending: Todoist is being told. failed: it couldn't be */
export type Tick = "waiting" | "sending" | "failed"
const [ticks, setTicks] = createState<ReadonlyMap<string, Tick>>(new Map())
export { ticks }

const timers = new Map<string, { source: number; at: number }>()

function mark(id: string, state: Tick | null) {
  const next = new Map(ticks.peek())
  if (state) next.set(id, state)
  else next.delete(id)
  setTicks(next)
}

function later(id: string, ms: number, act: () => void) {
  const source = GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
    timers.delete(id)
    act()
    return GLib.SOURCE_REMOVE
  })
  timers.set(id, { source, at: now() })
}

function forget(id: string) {
  const t = timers.get(id)
  if (t) GLib.source_remove(t.source)
  timers.delete(id)
}

/** completes a task after a moment; ticking it again within that moment takes it back */
export function tick(id: string) {
  const state = ticks.peek().get(id)
  if (state === "sending") return
  if (state === "waiting") {
    if (now() - (timers.get(id)?.at ?? 0) < TWICE_MS / 1000) return
    forget(id)
    return mark(id, null)
  }
  forget(id)
  mark(id, "waiting")
  later(id, UNDO_MS, () => complete(id))
}

// as Todoist's own apps: subtasks go with it, and a recurring task moves to its next date
async function complete(id: string) {
  mark(id, "sending")
  try {
    token ??= await secret("todoist")
    await call(`/tasks/${encodeURIComponent(id)}/close`, "")
    done(id)
  } catch (err) {
    if (err instanceof HttpError && err.status === 404) return done(id) // gone already
    problemOf(err)
    mark(id, "failed")
    later(id, FAILED_MS, () => mark(id, null))
    refreshAll() // it may have arrived all the same
  }
}

function done(id: string) {
  for (const e of entries.values()) if (e.feed.groups) show(e, { ...e.feed, groups: without(e.feed.groups, id) })
  mark(id, null)
  refreshAll()
}

const refreshAll = () => [...entries.keys()].forEach((query) => refresh(query, 0))

/** reads the filters saved in Todoist into `savedFilters` */
export async function refreshFilters() {
  asked = true
  try {
    token ??= await secret("todoist")
    if (!token) return
    const got = parseFilters(await call("/sync", `sync_token=*&resource_types=${encodeURIComponent('["filters"]')}`))
    if (got) setSavedFilters(got)
  } catch (e) {
    problemOf(e) // the form works without them; the widget itself says what is wrong
  }
}

/** a task, or Todoist itself */
export function openTodoist(id?: string) {
  opened()
  execAsync(["xdg-open", id ? `todoist://task?id=${encodeURIComponent(id)}` : "todoist://"]).catch(console.error)
}
