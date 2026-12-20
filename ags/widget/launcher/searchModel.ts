// The launcher's search core: one scorer for every source, the top hit, the sections under it,
// and what past searches teach it. Pure (no GTK) so it can be unit tested.
import { frecencyScore, type Frecency } from "./model.ts"

// ---- scoring ----

// lower case, accents dropped: "Café" is found by "cafe". Candidates are folded once, when they're loaded.
export function fold(s: string): string {
  const low = s.toLowerCase()
  // eslint-disable-next-line no-control-regex
  return /^[\x00-\x7f]*$/.test(low) ? low : low.normalize("NFD").replace(/\p{M}/gu, "")
}

const SEPARATORS = " -_.,()[]/+&:"
const atWord = (n: string, i: number) => i === 0 || SEPARATORS.includes(n[i - 1])

// where `q` starts a word in `n`, or -1
function wordAt(n: string, q: string): number {
  for (let i = n.indexOf(q); i >= 0; i = n.indexOf(q, i + 1)) if (atWord(n, i)) return i
  return -1
}

// Tiers, best first. A name never leaves its tier for being long or matching late in the name.
const EXACT = 110
const PREFIX = 100
const ALIAS = 96 // a whole other word for it ("reboot" for Restart)
const WORD = 80
const WORDS = 72 // every typed word starts a word, in any order
const INITIALS = 68 // "gc" → Google Chrome
const INSIDE = 60
const LOOSE = 30 // the letters in order with small gaps
// matches under this are guesses: they only count where a source has nothing better (rankHits)
export const SURE = 40

const late = (n: number) => Math.min(n, 90) / 10

// how well the folded query fits a folded name; 0 = not at all
export function score(q: string, n: string): number {
  if (!q || !n) return 0
  const at = n.indexOf(q)
  if (at === 0) return n.length === q.length ? EXACT : PREFIX - late(n.length)
  if (at > 0) {
    const w = wordAt(n, q)
    if (w > 0) return WORD - Math.min(late(w), 7)
  }
  // one letter inside a word says nothing
  if (q.length < 2) return 0
  if (q.includes(" ")) {
    const words = q.split(/\s+/).filter(Boolean)
    if (words.every((w) => wordAt(n, w) >= 0)) return WORDS
    if (at < 0 && words.every((w) => n.includes(w))) return INSIDE - 5
  } else if (n[0] === q[0] && startsInitials(q, n)) return INITIALS
  if (at > 0) return INSIDE - Math.min(late(at), 5)
  if (q.length < 3) return 0
  let i = -1
  let gaps = 0
  for (const c of q) {
    if (c === " ") continue
    const j = n.indexOf(c, i + 1)
    if (j < 0) return 0
    if (i >= 0) gaps += j - i - 1
    i = j
    if (gaps > q.length) return 0
  }
  return LOOSE - Math.min(gaps, LOOSE - 1)
}

function startsInitials(q: string, n: string): boolean {
  let k = 0
  for (let i = 0; i < n.length && k < q.length; i++)
    if (atWord(n, i) && !SEPARATORS.includes(n[i])) {
      if (n[i] !== q[k]) return false
      k++
    }
  return k === q.length
}

// a name, or one of the other words it goes by (an app's keywords, "reboot" for Restart), which
// never beat a name that fits as well
export function scoreAny(q: string, name: string, also: readonly string[] = []): number {
  let best = score(q, name)
  for (const a of also) {
    if (best >= WORD) break
    const s = score(q, a)
    if (s >= SURE) best = Math.max(best, s === EXACT ? ALIAS : s * 0.6)
  }
  return best
}

// a file: by its name, or with `paths` by the folders it's in ("trips notes", "docs/trips")
export function scoreFile(q: string, name: string, path: string, paths: boolean): number {
  const s = score(q, name)
  if (s >= SURE || !paths || q.length < 2) return s
  const words = q.split(" ").filter(Boolean)
  if (!words.every((w) => path.includes(w))) return s
  return SURE + (name.includes(words[words.length - 1]) ? 12 : 2)
}

// ---- what past picks teach ----

// query → the keys picked for it
export type Picks = Record<string, Frecency>
const PICK_QUERIES = 200
const PICK_KEYS = 4

export function learn(picks: Picks, q: string, key: string, now: number): Picks {
  const query = fold(q.trim())
  if (!query) return picks
  const was = picks[query] ?? {}
  const keys = { ...was, [key]: { n: (was[key]?.n ?? 0) + 1, last: now } }
  const kept = Object.entries(keys).sort((a, b) => b[1].last - a[1].last).slice(0, PICK_KEYS)
  const { [query]: _, ...rest } = picks
  // the newest query goes last; the oldest fall off the front
  return Object.fromEntries([...Object.entries(rest).slice(-(PICK_QUERIES - 1)), [query, Object.fromEntries(kept)]])
}

// What use adds to a match: up to 8 for being used a lot (reorders a tier), up to 24 for having
// been picked for this very query (climbs one tier, never from a guess to the top).
export function boost(key: string, q: string, store: Frecency, picks: Picks, now: number): number {
  const often = Math.min(8, frecencyScore(store[key], now) * 2)
  const picked = frecencyScore(picks[q]?.[key], now)
  return often + (picked > 0.05 ? 12 + 12 * Math.min(1, picked / 3) : 0)
}

// ---- ranking ----

export type Hit<T> = { item: T; score: number }

// the best `max` of a source, and how many matched in all. `sure`: they are matches, not guesses
export type Ranked<T> = { hits: Hit<T>[]; total: number; sure?: boolean }

// Keeps the best `max` as it goes, so 10,000 files are never sorted. Equal scores keep the
// incoming order. Guesses (under SURE) are dropped once anything sure matches.
export class Top<T> {
  private sure: Hit<T>[] = []
  private loose: Hit<T>[] = []
  private nSure = 0
  private nLoose = 0
  private readonly max: number
  constructor(max: number) {
    this.max = max
  }
  // `base`: the match alone (sure or a guess); `extra`: what use adds
  add(item: T, base: number, extra = 0) {
    if (base <= 0) return
    if (base >= SURE) {
      this.nSure++
      this.put(this.sure, item, base + extra)
    } else {
      this.nLoose++
      if (!this.nSure) this.put(this.loose, item, base + extra)
    }
  }
  private put(list: Hit<T>[], item: T, s: number) {
    if (list.length === this.max && s <= list[list.length - 1].score) return
    let i = list.length
    while (i > 0 && list[i - 1].score < s) i--
    list.splice(i, 0, { item, score: s })
    if (list.length > this.max) list.pop()
  }
  get ranked(): Ranked<T> {
    return this.nSure ? { hits: this.sure, total: this.nSure, sure: true } : { hits: this.loose, total: this.nLoose, sure: false }
  }
}

// ---- sections ----

export type Section<T> = {
  head?: string
  items: T[]
  // how many more there are, and the mode that shows them
  more?: number
  mode?: string
  big?: boolean // the boxed top hit
  grid?: boolean
}

export type Pool<T> = Ranked<T> & {
  mode: string
  head: string
  show: number // rows in the section
  lean?: number // added to its scores when competing for the top hit
  noTop?: boolean // never the top hit (clipboard text)
}

// the top hit, then each source's best few. `lead` (a sum, a typed command) is the top hit
// whatever else matches; a `risky` item never is.
export function sections<T extends { risky?: boolean }>(pools: Pool<T>[], lead: T | null = null): Section<T>[] {
  let top = lead
  if (!top) {
    let best = 0
    for (const p of pools) {
      if (p.noTop) continue
      const h = p.hits.find((x) => !x.item.risky)
      if (h && h.score + (p.lean ?? 0) > best) {
        best = h.score + (p.lean ?? 0)
        top = h.item
      }
    }
  }
  const out: Section<T>[] = top ? [{ head: "Top hit", items: [top], big: true }] : []
  for (const p of pools) {
    const rest = p.hits.filter((h) => h.item !== top)
    if (!rest.length) continue
    const taken = p.hits.length - rest.length
    const items = rest.slice(0, p.show).map((h) => h.item)
    out.push({ head: p.head, mode: p.mode, items, more: p.total - taken - items.length })
  }
  return out
}

// ---- selection ----

// The row selected for new results: the first, or none (-1) when that one ends the session and
// its name wasn't typed in full, so a quick Enter can't fire it.
export function firstSel(first: { name: string; risky?: boolean; also?: readonly string[] } | undefined, q: string): number {
  if (!first) return -1
  if (!first.risky) return 0
  const typed = fold(q.trim())
  return fold(first.name) === typed || (first.also ?? []).includes(typed) ? 0 : -1
}

// Results that arrive late (the clipboard, a conversion) keep the row the user moved to; when it's
// gone (deleted), the one that took its place
export function keepSel(ids: string[], was: { id?: string; at: number }, moved: boolean, fresh: number): number {
  if (!moved || was.id === undefined || !ids.length) return fresh
  const at = ids.indexOf(was.id)
  return at >= 0 ? at : Math.min(was.at, ids.length - 1)
}

// what Tab would add to the query: the rest of the top hit's name, "" when it doesn't start with it
export function completion(q: string, name: string | undefined): string {
  if (!q || !name || name.length <= q.length) return ""
  return name.toLowerCase().startsWith(q.toLowerCase()) ? name.slice(q.length) : ""
}

// ---- search history ----

const HISTORY_MAX = 50

// newest first, each search once (whatever its case)
export function remember(history: string[], q: string): string[] {
  const t = q.trim()
  if (!t) return history
  return [t, ...history.filter((h) => h.toLowerCase() !== t.toLowerCase())].slice(0, HISTORY_MAX)
}

// ---- moving through rows and grids ----

// items per line, top to bottom: 1 for a row, up to `cols` for a line of grid cells
export function linesOf(list: { items: unknown[]; grid?: boolean }[], cols: number): number[] {
  return list.flatMap((s) => {
    if (!s.grid) return s.items.map(() => 1)
    return Array.from({ length: Math.ceil(s.items.length / cols) }, (_, i) => Math.min(cols, s.items.length - i * cols))
  })
}

// ↑ and ↓. A list wraps around; a grid keeps the column and stops at its ends
export function moveLine(lines: number[], sel: number, by: 1 | -1): number {
  const n = lines.reduce((a, b) => a + b, 0)
  if (!n) return -1
  if (sel < 0) return by > 0 ? 0 : n - 1
  if (lines.every((l) => l === 1)) return (sel + by + n) % n
  let line = 0
  let start = 0
  while (sel >= start + lines[line]) start += lines[line++]
  if (by > 0) return line + 1 < lines.length ? start + lines[line] + Math.min(sel - start, lines[line + 1] - 1) : n - 1
  return line ? start - lines[line - 1] + Math.min(sel - start, lines[line - 1] - 1) : 0
}
