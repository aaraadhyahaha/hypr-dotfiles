// Todoist tasks for the desktop's Todoist widget: splitting a filter, parsing the API's answers and
// sorting. Pure, so it can be unit tested. The I/O lives in todoist.ts.

const DAY = 86400000
const utc = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number)
  return Date.UTC(y, m - 1, d)
}

const WEEKDAY = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTH = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// "Today", "Tomorrow", "Yesterday", else "Thu 19 Nov"
export function dayLabel(iso: string, todayIso: string) {
  const diff = (utc(iso) - utc(todayIso)) / DAY
  if (diff === 0) return "Today"
  if (diff === 1) return "Tomorrow"
  if (diff === -1) return "Yesterday"
  const d = new Date(utc(iso))
  return `${WEEKDAY[d.getUTCDay()]} ${d.getUTCDate()} ${MONTH[d.getUTCMonth()]}`
}

export type TodoistTask = {
  id: string
  title: string
  dueDate: string | null // "YYYY-MM-DD", local
  dueTime: string | null // "HH:MM", local
  priority: number // the API's: 4 is what the apps call p1
  fixed: boolean // "* " in front: a heading of sorts, Todoist gives it no checkbox
}

/** the tasks of one part of a filter */
export type Group = { query: string; tasks: TodoistTask[] }

export type SavedFilter = { id: string; name: string; query: string }

/** "today, #Work" is two lists in Todoist, and the API takes one at a time. `\,` is a comma in a name */
export const splitQuery = (query: string) =>
  query
    .split(/(?<!\\),/)
    .map((q) => q.trim())
    .filter(Boolean)

// task names are markdown; the widget shows one plain line
export function plainTitle(text: string) {
  return text
    .replace(/^\* /, "") // a task without a checkbox
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|~~|`)(.+?)\1/g, "$2")
    .replace(/(^|\s)([*_])(\S(?:.*?\S)?)\2(?=\s|$)/g, "$1$3")
    .replace(/\s+/g, " ")
    .trim()
}

const two = (n: number) => String(n).padStart(2, "0")

// "2026-12-28", "2026-12-28T15:00:00" (local wherever you are), or "…Z" (a fixed moment)
function due(date: unknown): Pick<TodoistTask, "dueDate" | "dueTime"> {
  const m = typeof date === "string" ? date.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2})\S*?(Z)?)?$/) : null
  if (!m) return { dueDate: null, dueTime: null }
  if (!m[3]) return { dueDate: m[1], dueTime: m[2] ?? null }
  const d = new Date(date as string)
  return {
    dueDate: `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`,
    dueTime: `${two(d.getHours())}:${two(d.getMinutes())}`,
  }
}

function task(t: any): TodoistTask | null {
  if (!t || typeof t.id !== "string" || typeof t.content !== "string" || t.checked === true) return null
  return {
    id: t.id,
    title: plainTitle(t.content) || "Untitled task",
    ...due(t.due?.date ?? t.deadline?.date),
    priority: typeof t.priority === "number" ? t.priority : 1,
    fixed: t.content.startsWith("* "),
  }
}

function json(text: string): any {
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

/** one page of tasks, and where the next one starts; null when it isn't one */
export function parsePage(text: string): { tasks: TodoistTask[]; next: string | null } | null {
  const j = json(text)
  if (!Array.isArray(j?.results)) return null
  return {
    tasks: j.results.map(task).filter((t: TodoistTask | null) => t !== null),
    next: typeof j.next_cursor === "string" && j.next_cursor ? j.next_cursor : null,
  }
}

const LAST = "~" // after every digit
const when = (t: TodoistTask) => `${t.dueDate ?? LAST} ${t.dueTime ?? LAST}`

/** by date and time (none comes last), then priority, else as Todoist sent them */
export const byDue = (tasks: TodoistTask[]) =>
  [...tasks].sort((a, b) => (when(a) < when(b) ? -1 : when(a) > when(b) ? 1 : b.priority - a.priority))

export const isLate = (t: TodoistTask, todayIso: string) => t.dueDate !== null && t.dueDate < todayIso

/** a row's end: "15:00", "Today", "Tomorrow 15:00", "Thu 19 Nov" or nothing */
export function dueText(t: TodoistTask, todayIso: string) {
  if (!t.dueDate) return ""
  if (t.dueDate === todayIso && t.dueTime) return t.dueTime
  const day = dayLabel(t.dueDate, todayIso)
  return t.dueTime ? `${day} ${t.dueTime}` : day
}

/** the same lists without one task */
export const without = (groups: Group[], id: string): Group[] =>
  groups.map((g) => ({ ...g, tasks: g.tasks.filter((t) => t.id !== id) }))

/** the filters saved in Todoist, in its order; null when the answer isn't a sync */
export function parseFilters(text: string): SavedFilter[] | null {
  const j = json(text)
  if (!Array.isArray(j?.filters)) return null
  return j.filters
    .filter((f: any) => f && typeof f.name === "string" && typeof f.query === "string" && !f.is_deleted)
    .sort((a: any, b: any) => (a.item_order ?? 0) - (b.item_order ?? 0))
    .map((f: any) => ({ id: String(f.id), name: f.name, query: f.query }))
}
