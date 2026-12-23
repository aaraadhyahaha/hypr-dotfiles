// Per-app audio indicator: which app a stream belongs to, what the app's icon says and when,
// and where the disc and its hit area lie.

import type { Rect } from "./types.ts"

export type Sound = "playing" | "muted"
export type StreamState = { running: boolean; muted: boolean }

/** what the app's streams are doing right now, before the delays */
export function soundOf(streams: StreamState[]): Sound | null {
  if (streams.some((s) => s.running && !s.muted)) return "playing"
  return streams.some((s) => s.muted) ? "muted" : null
}

/** a click or the menu row: mute them all, unless all of them already are */
export const muteNext = (streams: StreamState[]) => streams.some((s) => !s.muted)

// ---------- timing ----------

/** what an icon shows, and which one-shot timer is running */
export type Hold = { shown: Sound | null; wait: "show" | "hide" | null }
export const IDLE: Hold = { shown: null, wait: null }

/** the streams changed: `sound` is soundOf of them, `count` how many there are */
export function hold(h: Hold, sound: Sound | null, count: number): Hold {
  if (sound) return h.shown ? { shown: sound, wait: null } : { shown: null, wait: "show" }
  if (!h.shown) return IDLE
  // unmuted but silent: no slash while it lingers. A stream that left keeps the look it had.
  return { shown: h.shown === "muted" && count ? "playing" : h.shown, wait: "hide" }
}

/** the timer ran out */
export const fired = (h: Hold, sound: Sound | null): Hold => (h.wait === "show" ? { shown: sound, wait: null } : IDLE)

// ---------- matching ----------

type Props = Record<string, unknown>
const str = (p: Props, k: string) => (p[k] === undefined || p[k] === null ? "" : String(p[k]))

// an interpreter or engine names no app
const GENERIC = /^(python[\d.]*|node|java|gjs|electron|ruby|perl|sh|bash|wine.*)$/i

/** the names a stream (its node's and client's properties) goes by, most telling first */
export function hintsOf(p: Props): string[] {
  const binary = str(p, "application.process.binary")
  let name = str(p, "application.name")
  // Electron apps all call themselves Chromium
  if (/^chromium\b/i.test(name) && binary && !/chrom/i.test(binary)) name = ""
  const ids = [str(p, "pipewire.access.portal.app_id"), str(p, "application.id")]
  return [...ids, binary, name].filter((h) => h && !GENERIC.test(h))
}

/** the client's process, as the host numbers it; null when nothing says */
export function pidOf(p: Props): number | null {
  // behind pipewire-pulse the socket's peer is that server; in a sandbox the client's own number means nothing here
  const sandbox = !!str(p, "pipewire.access.portal.app_id") || /flatpak/.test(str(p, "pipewire.access"))
  const peer = str(p, "client.api") === "pipewire-pulse" ? 0 : Number(p["pipewire.sec.pid"])
  const own = sandbox ? 0 : Number(p["application.process.id"])
  const pid = own || peer
  return pid > 1 ? pid : null
}

/** `pid` and its ancestors, short of init */
export function ancestors(pid: number | null, parentOf: (pid: number) => number | null): number[] {
  const out: number[] = []
  for (let p = pid; p !== null && p > 1 && out.length < 32; p = parentOf(p)) out.push(p)
  return out
}

/** the parent in the text of /proc/<pid>/stat (the name before it may hold spaces and brackets) */
export function ppidOfStat(stat: string): number | null {
  const n = Number(stat.slice(stat.lastIndexOf(")") + 1).trim().split(/\s+/)[1])
  return Number.isInteger(n) && n > 0 ? n : null
}

/** a sound of the shell's own */
export const isShell = (p: Props, pid: number | null, self: number) => pid === self || /^(ags|io\.astal\.ags)$/i.test(str(p, "application.id") || str(p, "application.name"))

/**
 * The dock app a stream belongs to, or null. `byName`: what its hints matched. Else the nearest
 * process of `chain` that has windows: one app's, or nobody can say. Past the shell it is the shell's.
 */
export function matchStream(byName: string | null, chain: number[], windows: ReadonlyMap<number, ReadonlySet<string>>, self: number): string | null {
  if (byName) return byName
  for (const pid of chain) {
    if (pid === self) return null
    const keys = windows.get(pid)
    if (keys) return keys.size === 1 ? [...keys][0] : null
  }
  return null
}

// ---------- geometry ----------

/** the glyph's ink, of the disc's height */
const INK = 0.72
/** the hit area around a disc: 22px around the 16px one */
const REACH = 3 / 16

/** the font size that makes the glyph's ink fill its share of a disc `h` high; `ink`: measured at `refPx` */
export const glyphPx = (h: number, ink: { w: number; h: number }, refPx: number) => (refPx * INK * h) / Math.max(ink.w, ink.h)

/**
 * The disc: the badge's twin on the other top corner. `side` and `over` are the badge's height and
 * overhang as drawn. With a wide badge on a small icon it moves out, to stay `gap` clear of it.
 */
export function discRect(icon: Rect, side: number, over: number, badgeLeft: number | null, gap: number): Rect {
  const x = icon.x - over
  return { x: badgeLeft === null ? x : Math.min(x, badgeLeft - gap - side), y: icon.y - over, w: side, h: side }
}

export function hitRect(disc: Rect): Rect {
  const by = disc.h * REACH
  return { x: disc.x - by, y: disc.y - by, w: disc.w + 2 * by, h: disc.h + 2 * by }
}
