// Badges and progress from two sources: the Unity LauncherEntry D-Bus signal (apps report
// their own count/progress) and unseen notifications (everything else).

import type { Rect } from "./types.ts"
import { clamp01 } from "../../service/values.ts"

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
    progress: clamp01(num("progress", p.progress)),
    progressVisible: bool("progress-visible", p.progressVisible),
    urgent: bool("urgent", p.urgent),
  }
}

export type Note = { key: string; time: number; id?: number }

/**
 * Notifications per app that arrived after the app was last focused. Times are whole seconds, so one
 * from the very second of that look counts unless its id was there to be `read`. `since`: the look
 * assumed for an app never focused (the shell's start, so kept history badges nothing).
 */
export function unseen(notifications: Note[], seen: Record<string, number>, read: ReadonlySet<number> = new Set(), since = 0): Record<string, number> {
  const out: Record<string, number> = {}
  for (const n of notifications) {
    const at = seen[n.key] ?? since
    if (n.time > at || (n.time === at && n.id !== undefined && !read.has(n.id))) out[n.key] = (out[n.key] ?? 0) + 1
  }
  return out
}

// what the shell sends itself (service/pomodoro.ts, service/timer.ts, dock/trash.ts): no app's business
const OWN = ["pomodoro", "timer", "trash"]
export const isOwn = (appName: string) => OWN.includes(appName.toLowerCase())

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

/**
 * The badges to show, by dock app key; apps with nothing to show are left out. `entries` are keyed by
 * lower-cased entry key. The focused app is not asking for attention.
 */
export function composeBadges(apps: string[], entries: ReadonlyMap<string, Entry>, counts: Record<string, number>, focused: string | null): Record<string, Badge> {
  const out: Record<string, Badge> = {}
  for (const key of new Set([...apps, ...Object.keys(counts)])) {
    const b = badgeFor(entries.get(key.toLowerCase()), counts[key] ?? 0)
    if (key === focused) b.urgent = false
    if (b.text !== null || b.progress !== null || b.urgent) out[key] = b
  }
  return out
}

// ---------- geometry, designed at 48px icons ----------

export type BadgeMetrics = { px: number; h: number; pad: number; over: number; ring: number }

/** the capsule at rest for icons of `size`: text `px` (never under 10), height, side padding, overhang, ring */
export function badgeMetrics(size: number): BadgeMetrics {
  const px = Math.max(10, Math.round((11 * size) / 48))
  const h = Math.round((px * 16) / 11)
  return { px, h, pad: h / 4, over: h / 4, ring: (1.5 * h) / 16 }
}

/** the progress capsule over `icon` (the icon as drawn; `size`: its resting size) */
export function barRect(icon: Rect, size: number): Rect {
  const h = (Math.max(6, Math.round((size * 7) / 48)) * icon.w) / size
  return { x: icon.x + icon.w * 0.14, y: icon.y + icon.h * 0.72, w: icon.w * 0.72, h }
}

/** the dark margin the capsule keeps all round its fill */
export const barInset = (icon: Rect, size: number) => (((1.5 * size) / 48) * icon.w) / size

/** the fill, `inset` inside the capsule; from 0 it jumps to a full round dot, so its ends never break */
export function fillRect(bar: Rect, inset: number, progress: number): Rect {
  const h = bar.h - 2 * inset
  const w = progress > 0 ? Math.max(h, (bar.w - 2 * inset) * Math.min(1, progress)) : 0
  return { x: bar.x + inset, y: bar.y + inset, w, h }
}
