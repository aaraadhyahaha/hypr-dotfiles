// Badges and progress from two sources: the Unity LauncherEntry D-Bus signal (apps report
// their own count/progress) and unseen notifications (everything else).

export type Entry = { count: number; countVisible: boolean; progress: number; progressVisible: boolean; urgent: boolean }
export const EMPTY_ENTRY: Entry = { count: 0, countVisible: false, progress: 0, progressVisible: false, urgent: false }

export const entryKey = (uri: string) => uri.replace(/^application:\/\//, "").replace(/\.desktop$/, "")

/** an Update signal carries only the properties that changed */
export function mergeEntry(prev: Entry | undefined, props: Record<string, unknown>): Entry {
  const p = prev ?? EMPTY_ENTRY
  const num = (k: string, or: number) => (typeof props[k] === "number" ? (props[k] as number) : or)
  const bool = (k: string, or: boolean) => (typeof props[k] === "boolean" ? (props[k] as boolean) : or)
  return {
    count: num("count", p.count),
    countVisible: bool("count-visible", p.countVisible),
    progress: Math.min(1, Math.max(0, num("progress", p.progress))),
    progressVisible: bool("progress-visible", p.progressVisible),
    urgent: bool("urgent", p.urgent),
  }
}

/** notifications per app that arrived after the app was last focused */
export function unseen(notifications: { key: string; time: number }[], seen: Record<string, number>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const n of notifications) if (n.time > (seen[n.key] ?? 0)) out[n.key] = (out[n.key] ?? 0) + 1
  return out
}

export type Badge = { text: string | null; progress: number | null; urgent: boolean }

export function badgeFor(entry: Entry | undefined, notifications: number): Badge {
  const own = entry?.countVisible && entry.count > 0 ? entry.count : 0
  const n = own || notifications
  return {
    text: n > 99 ? "99+" : n > 0 ? String(n) : null,
    progress: entry?.progressVisible ? entry.progress : null,
    urgent: entry?.urgent ?? false,
  }
}
