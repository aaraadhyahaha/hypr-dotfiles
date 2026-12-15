// Notification presentation model. Pure (no GTK) so it can be unit tested.

const CRITICAL = 2
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

// How long a toast stays up in ms; null = until dismissed.
export function toastTimeout(
  n: { expireTimeout: number; urgency: number },
  fallback = 5000,
): number | null {
  if (n.urgency === CRITICAL || n.expireTimeout === 0) return null
  return n.expireTimeout < 0 ? fallback : n.expireTimeout
}

// Compact age label: now, 5m, 3h, Mon, 12 Oct.
export function relTime(nowSec: number, timeSec: number): string {
  const age = nowSec - timeSec
  if (age < 60) return "now"
  if (age < 3600) return `${Math.floor(age / 60)}m`
  if (age < 86400) return `${Math.floor(age / 3600)}h`
  const d = new Date(timeSec * 1000)
  if (age < 7 * 86400) return DAYS[d.getDay()]
  return `${d.getDate()} ${MONTHS[d.getMonth()]}`
}

// Groups ordered by their newest notification, items newest first.
// Times are whole seconds, so ties fall back to the (ever-growing) id.
export function groupByApp<T extends { appName: string; time: number; id: number }>(
  list: T[],
): { app: string; items: T[] }[] {
  const groups = new Map<string, T[]>()
  for (const n of [...list].sort((a, b) => b.time - a.time || b.id - a.id)) {
    const g = groups.get(n.appName)
    g ? g.push(n) : groups.set(n.appName, [n])
  }
  return [...groups].map(([app, items]) => ({ app, items }))
}

// "None", "3 from Slack", "5 from 2 apps"
export function notifSummary(groups: { app: string; items: unknown[] }[]): string {
  const n = groups.reduce((sum, g) => sum + g.items.length, 0)
  if (n === 0) return "None"
  return `${n} from ${groups.length === 1 && groups[0].app ? groups[0].app : `${groups.length} app${groups.length === 1 ? "" : "s"}`}`
}
