// Motion tasks for the desktop's Motion widget: parsing GET /api/agenda and sorting the tasks
// into its filters. Pure, so it can be unit tested. The I/O lives in motion.ts.

export type MotionTask = {
  id: string
  title: string
  dueDate: string // "YYYY-MM-DD", in the owner's timezone
  dueTime: string | null // "HH:MM"
}

export type Filter = "overdue" | "today" | "upcoming"

export const FILTERS: { id: Filter; name: string }[] = [
  { id: "overdue", name: "Overdue" },
  { id: "today", name: "Today" },
  { id: "upcoming", name: "Upcoming" },
]

// today plus 13 days, the range Motion's own Upcoming page shows
export const AGENDA_DAYS = 14

const ISO_DAY = /^\d{4}-\d{2}-\d{2}$/
const HHMM = /^\d{2}:\d{2}$/

function task(t: any): MotionTask | null {
  if (!t || typeof t.id !== "string" || typeof t.title !== "string" || t.done === true) return null
  if (typeof t.dueDate !== "string" || !ISO_DAY.test(t.dueDate)) return null
  return {
    id: t.id,
    title: t.title.trim() || "Untitled task",
    dueDate: t.dueDate,
    dueTime: typeof t.dueTime === "string" && HHMM.test(t.dueTime) ? t.dueTime : null,
  }
}

// `{ today, overdue: Task[], days: { day: Task[] } }` flattened, keeping the server's order
// (date, then time, then position); null when the body isn't an agenda
export function parseAgenda(text: string): MotionTask[] | null {
  let j: any
  try {
    j = JSON.parse(text)
  } catch {
    return null
  }
  if (!j || !Array.isArray(j.overdue) || !j.days || typeof j.days !== "object") return null
  const days = Object.keys(j.days)
    .sort()
    .flatMap((d) => (Array.isArray(j.days[d]) ? j.days[d] : []))
  return [...j.overdue, ...days].map(task).filter((t): t is MotionTask => t !== null)
}

// sorted against the local date, not the server's answer: a list read yesterday and still on
// screen (offline overnight) moves its tasks to Overdue by itself
export function byFilter(tasks: MotionTask[], todayIso: string): Record<Filter, MotionTask[]> {
  return {
    overdue: tasks.filter((t) => t.dueDate < todayIso),
    today: tasks.filter((t) => t.dueDate === todayIso),
    upcoming: tasks.filter((t) => t.dueDate > todayIso),
  }
}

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

// a row's right column: today only needs the time; other days need the date too
export function dueLabel(t: MotionTask, todayIso: string) {
  if (t.dueDate === todayIso) return t.dueTime ?? ""
  const day = dayLabel(t.dueDate, todayIso)
  return t.dueTime ? `${day} · ${t.dueTime}` : day
}
