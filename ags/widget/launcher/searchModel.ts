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
const separates = new Uint8Array(128)
for (const c of SEPARATORS) separates[c.charCodeAt(0)] = 1
const isSep = (n: string, i: number) => separates[n.charCodeAt(i)] === 1
const atWord = (n: string, i: number) => i === 0 || isSep(n, i - 1)

// where `q` starts a word in `n`, or -1
function wordAt(n: string, q: string): number {
  for (let i = n.indexOf(q); i >= 0; i = n.indexOf(q, i + 1)) if (atWord(n, i)) return i
  return -1
}

// Tiers, best first. A name never leaves its tier for being long or matching late in the name.
const EXACT = 110
const PREFIX = 100
const NAMED = 93 // a whole word of an app's or action's name, wherever it is
const ALIAS = 96 // a whole other word for it that we chose ("reboot" for Restart)
const CLAIMED = 82 // one the app lists itself: they list many, so even much use keeps it under NAMED
const WORD = 80
const WORDS = 72 // every typed word starts a word, in any order
const JOINED = 88 // the same letters with other spaces: "wifi" → Wi-Fi, "fire fox" → Firefox
const JOINED_LATE = 74 // the same, from a later word
const INITIALS = 68 // "gc" → Google Chrome, "vscode" → Visual Studio Code
const INSIDE = 56 // inside a word: four letters or more, or up to the word's end ("fox")
const CHANCE = 45 // two or three letters in the middle of a word, most likely by chance
const LOOSE = 30 // the letters in order with small gaps
const KEYWORD = 0.65 // what a match on another word for it is worth
/** the same for the words we gave our own actions: "caff" means Keep awake as much as "keep" does */
export const OWN_WORD = 0.9
// matches under this are guesses: they only count where a source has nothing better (Top)
export const SURE = 40
// matches from here up are what was typed: corrected typos (`speller`) don't show beside them
const REAL = 46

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
    const j = joined(q, n)
    if (j) return j
    if (at < 0 && words.every((w) => n.includes(w))) return INSIDE - 5
  } else {
    const j = joined(q, n)
    if (j) return j
    if (n[0] === q[0] && startsInitials(q, n)) return INITIALS
  }
  if (at > 0) return (q.length > 3 || endsWord(n, q) ? INSIDE : CHANCE) - Math.min(late(at), 4)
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

const endsWord = (n: string, q: string) => {
  for (let i = n.indexOf(q); i >= 0; i = n.indexOf(q, i + 1)) {
    const end = i + q.length
    if (end === n.length || isSep(n, end)) return true
  }
  return false
}

// the query from the start of a word on, whatever the spaces and dashes in either; 0 = no
function joined(q: string, n: string): number {
  for (let start = n.indexOf(q[0]); start >= 0; start = n.indexOf(q[0], start + 1)) {
    if (!atWord(n, start)) continue
    let i = 0
    let j = start
    for (;;) {
      while (i < q.length && isSep(q, i)) i++
      if (i === q.length) return start ? JOINED_LATE : JOINED - Math.min(late(n.length), 5)
      while (j < n.length && isSep(n, j)) j++
      if (j === n.length || n.charCodeAt(j) !== q.charCodeAt(i)) break
      i++
      j++
    }
  }
  return 0
}

// one letter per word from the first word on; the last word may be typed further ("vscode")
function startsInitials(q: string, n: string): boolean {
  let k = 0
  for (let i = 0; i < n.length && k < q.length; i++)
    if (atWord(n, i) && !isSep(n, i)) {
      if (k > 0 && q.length - k >= 3 && n.startsWith(q.slice(k), i)) return true
      if (n[i] !== q[k]) return false
      k++
    }
  return k === q.length
}

const wholeWord = (q: string, n: string) => {
  for (let i = wordAt(n, q); i >= 0; i = n.indexOf(q, i + 1)) {
    const end = i + q.length
    if (atWord(n, i) && (end === n.length || isSep(n, end))) return true
  }
  return false
}

// a name, or one of the other words it goes by (an app's keywords, "reboot" for Restart), which
// never beat a name that fits as well
export function scoreAny(q: string, name: string, also: readonly string[] = [], worth = KEYWORD): number {
  let best = score(q, name)
  // a whole word of its name: "code" is Visual Studio Code before an app with that keyword
  if (best >= WORDS && best < NAMED && q.length > 2 && wholeWord(q, name)) best = NAMED
  for (const a of also) {
    if (best >= ALIAS) break
    const s = score(q, a)
    if (s >= SURE) best = Math.max(best, s !== EXACT ? s * worth : worth === OWN_WORD ? ALIAS : CLAIMED)
  }
  return best
}

// a file: by its name, or with `paths` by the folders it's in ("trips notes", "docs/trips")
export function scoreFile(q: string, name: string, path: string, paths: boolean): number {
  const s = score(q, name)
  if (s >= SURE || !paths || q.length < 2) return s
  const words = q.split(" ").filter(Boolean)
  if (!words.every((w) => path.includes(w))) return s
  return REAL + (name.includes(words[words.length - 1]) ? 8 : 2)
}

// ---- what kind of thing it is ----

// The launcher is for doing and opening things. Among thousands of files one is always called what
// was typed, so a name alone says less about a file than about an app or an action.
const FILE = -28 // a fitting file is behind an app or action that fits at all well
const CODE = -8 // and source code behind documents, also among files
const CODE_FILE = /\.(?:[cm]?[jt]sx?|vue|svelte|s?css|less|html?|py|pyc|rs|go|c|h|cc|cpp|hpp|java|kt|swift|rb|php|lua|sh|fish|zsh|bash|qml|vala|blp|ui|json[c5]?|ya?ml|toml|ini|conf|cfg|lock|xml|svg|map|sql|patch|diff|o|so|d|log|br|gz|wasm)$/i

// an ending was typed ("caffeine.tsx", "notes.p"): that can only mean a file
const typesEnding = (q: string, name: string) => /[^\s.]\.[a-z]\w*$/.test(q) && fold(name).includes(q)

// What people call an app of a kind, whatever its own name and keywords say (desktop entry categories)
const KINDS: Record<string, string[]> = {
  TerminalEmulator: ["terminal", "console", "shell"],
  WebBrowser: ["browser", "internet", "web"],
  TextEditor: ["editor", "text editor"],
  IDE: ["ide", "editor"],
  FileManager: ["file manager", "folders"],
  Calculator: ["calculator"],
  Calendar: ["calendar"],
  Email: ["email", "mail"],
  InstantMessaging: ["chat", "messages"],
  Music: ["music"],
  Player: ["player"],
  Monitor: ["task manager", "system monitor"],
  Photography: ["photos"],
}
export const kindWords = (categories: readonly string[]): string[] => [...new Set(categories.flatMap((c) => KINDS[c] ?? []))]

/** what being source code takes off a file's score, among files too; nothing when its ending was typed */
export const codeLean = (q: string, name: string): number => (CODE_FILE.test(name) && !typesEnding(q, name) ? CODE : 0)

/** what a file has to make up for to be the top hit (`codeLean` is already in its score) */
export const fileLean = (q: string, name: string): number => (typesEnding(q, name) ? 0 : FILE)

// What ends the session competes with files like any action. But until it is typed in full it is not the
// top hit where an app or another action (`rivals`: those of both) fits too: "lo" isn't yet Log Out
export function riskyLean(q: string, item: Named, rivals: readonly Hit<Named>[]): number {
  if (!item.risky || typedInFull(q, item)) return 0
  return rivals.some((h) => !h.item.risky && h.score >= WORDS) ? -Infinity : 0
}

// ---- typos ----

// What each slip costs, in letters. Common slips cost less than a wrong letter, so "zne" is nearer
// to "zen" than to "zebra".
const SWAPPED = 0.6 // two letters in the wrong order
const DOUBLED = 0.5 // a double letter typed once, or a single one twice
const MISSED = 0.8
const EXTRA = 0.9
const NEIGHBOUR = 0.7 // the key next to it, or a letter that sounds alike
const WRONG = 1
const FIRST = 0.25 // on top: people rarely get the first letter wrong

// how much may be wrong in a word; one or two letters are too few to guess from
const allowed = (letters: number) => (letters < 3 ? 0 : letters < 4 ? 0.95 : letters < 5 ? 1.05 : letters < 8 ? 1.8 : 2.6)

const NEAR = 60
const LONGEST = 32 // longer words are not corrected
const SPARE = 3 // letters a word may be longer than what was typed of it
const KEYWORD_LEN = 24 // a longer "other word" is a sentence: anything is close to some part of it

const mixups = new Uint8Array(128 * 128) // [a * 128 + b]: easily typed for each other
{
  const both = (a: string, b: string) => {
    const [x, y] = [a.charCodeAt(0), b.charCodeAt(0)]
    mixups[x * 128 + y] = mixups[y * 128 + x] = 1
  }
  // each row sits half a key right of the one above it
  const keys = ["qwertyuiop", "asdfghjkl", "zxcvbnm"]
  keys.forEach((row, r) => {
    for (let i = 0; i < row.length; i++) {
      if (row[i + 1]) both(row[i], row[i + 1])
      const under = keys[r + 1]
      if (under?.[i]) both(row[i], under[i])
      if (i && under?.[i - 1]) both(row[i], under[i - 1])
    }
  })
  for (const p of ["ae", "ei", "ao", "ou", "iy", "ck", "sz", "cs", "gj", "vw", "kq"]) both(p[0], p[1])
}

const bit = (c: number) => (c >= 97 && c <= 122 ? 1 << (c - 97) : 0)
/** which letters are in a folded name, a bit each: rules most names out at a glance */
export function letters(s: string): number {
  let m = 0
  for (let i = 0; i < s.length; i++) m |= bit(s.charCodeAt(i))
  return m
}
function countBits(m: number): number {
  let n = 0
  for (; m; m &= m - 1) n++
  return n
}

// one table for every comparison: this runs over thousands of names per key
const COLS = LONGEST + SPARE + 1
const table = new Float64Array((LONGEST + 1) * COLS)
const typed = new Uint16Array(LONGEST)
const word = new Uint16Array(LONGEST + SPARE)

// How near `w` comes to the start of a word of `n` (a weighted edit distance with swaps). The end of
// the word may still be missing. `cost`: what's wrong; `whole`: the word was typed to its end.
type Close = { cost: number; whole: boolean; at: number }
function closest(w: string, n: string, inName: number): Close | null {
  const m = w.length
  const limit = allowed(m) + 1e-9
  if (limit < 0.1) return null
  const mask = letters(w)
  // a letter that isn't there at all costs at least NEIGHBOUR
  if (countBits(mask & ~inName) * NEIGHBOUR > limit) return null
  for (let i = 0; i < m; i++) typed[i] = w.charCodeAt(i)
  let best: Close | null = null
  let bestScore = -Infinity
  for (let start = 0; start < n.length; start++) {
    if (!atWord(n, start) || isSep(n, start)) continue
    // the letters from here on, over spaces: "googelchrome"
    let len = 0
    let has = 0
    for (let i = start; i < n.length && len < m + SPARE; i++) {
      if (isSep(n, i)) continue
      const c = n.charCodeAt(i)
      word[len++] = c
      has |= bit(c)
    }
    // one of the first two letters is there, or it's another word
    const [a, b] = [word[0], len > 1 ? word[1] : word[0]]
    if (typed[0] !== a && typed[0] !== b && typed[1] !== a && typed[1] !== b) continue
    // the same check for this word
    if (countBits(mask & ~has) * NEIGHBOUR > limit) continue
    const first = word[0] === typed[0] ? 0 : FIRST
    if (!fillTable(m, len, limit - first)) continue
    for (let j = 1; j <= len; j++) {
      const cost = table[m * COLS + j] + first
      if (cost > limit) continue
      const whole = endsAfter(n, start, j)
      const s = nearScore(cost, m, whole, start)
      if (s > bestScore) {
        bestScore = s
        best = { cost, whole, at: start }
      }
    }
  }
  return best
}

// does a word end after `count` letters from `start`?
function endsAfter(n: string, start: number, count: number): boolean {
  let i = start
  for (; count; i++) if (!isSep(n, i)) count--
  return i === n.length || isSep(n, i)
}

// the distances between the first `m` letters of `typed` and `len` of `word`; false once all are over `limit`
function fillTable(m: number, len: number, limit: number): boolean {
  for (let j = 0; j <= len; j++) table[j] = j * MISSED
  let leastBefore = 0
  for (let i = 1; i <= m; i++) {
    const row = i * COLS
    const up = row - COLS
    const c = typed[i - 1]
    const extra = i > 1 && c === typed[i - 2] ? DOUBLED : EXTRA
    let least = (table[row] = table[up] + extra)
    for (let j = 1; j <= len; j++) {
      const d = word[j - 1]
      let v = table[up + j - 1]
      if (c !== d) v += c < 128 && d < 128 && mixups[c * 128 + d] ? NEIGHBOUR : WRONG
      const more = table[up + j] + extra
      if (more < v) v = more
      const less = table[row + j - 1] + (j > 1 && d === word[j - 2] ? DOUBLED : MISSED)
      if (less < v) v = less
      if (i > 1 && j > 1 && c !== d && c === word[j - 2] && typed[i - 2] === d) {
        const swap = table[up - COLS + j - 2] + SWAPPED
        if (swap < v) v = swap
      }
      table[row + j] = v
      if (v < least) least = v
    }
    // a swap reaches the next row from the one before
    if (least > limit && leastBefore + SWAPPED > limit) return false
    leastBefore = least
  }
  return true
}

const nearScore = (cost: number, typed: number, whole: boolean, at: number) =>
  NEAR - (40 * cost) / typed + (whole ? 3 : 0) - (at ? 3 : 0)

/** Reads a folded query as one with typos: a function that says how well it fits a folded name (and
 * the other words for it) then, 0 = not at all. Always over SURE. Made once per search. */
export function speller(q: string): (name: string, also?: readonly string[]) => number {
  const words = q.split(/\s+/).filter(Boolean)
  const all = words.join("")
  if (all.length < 3 || all.length > LONGEST) return () => 0
  const fit = (n: string): number => {
    const has = letters(n)
    const one = closest(all, n, has)
    let best = one ? nearScore(one.cost, all.length, one.whole, one.at) : 0
    if (words.length > 1) {
      let cost = 0
      let whole = true
      let at = n.length
      for (const w of words) {
        const c: Close | null = wordAt(n, w) >= 0 ? { cost: 0, whole: true, at: wordAt(n, w) } : closest(w, n, has)
        if (!c) return best
        cost += c.cost
        whole &&= c.whole
        at = Math.min(at, c.at)
      }
      best = Math.max(best, nearScore(cost, all.length, whole, at))
    }
    return best
  }

  return (name, also = []) => {
    let best = fit(name)
    for (const a of also) if (a.length <= KEYWORD_LEN) best = Math.max(best, fit(a) - 8)
    return best > SURE ? best : 0
  }
}

/** The same for a file: each word is in its name or, for a little less, in the folders it's in. `dir`
 * is the same string for all files of a folder, which is then looked at once; `has`: the name's `letters`. */
export function pathSpeller(q: string): (name: string, dir: string, has: number) => number {
  const words = q.split(" ").filter(Boolean)
  const all = words.reduce((sum, w) => sum + w.length, 0)
  if (all < 3 || words.some((w) => w.length > LONGEST)) return () => 0
  const costOf = (w: string, s: string, has: number) => (s.includes(w) ? 0 : (closest(w, s, has)?.cost ?? Infinity))
  const dirs = new Map<string, number[]>()
  return (name, dir, has) => {
    let inDir = dirs.get(dir)
    if (!inDir) dirs.set(dir, (inDir = words.map((w) => costOf(w, dir, letters(dir)))))
    let cost = 0
    let less = 0
    for (let i = 0; i < words.length; i++) {
      const own = costOf(words[i], name, has)
      if (own > inDir[i]) less = 10
      cost += Math.min(own, inDir[i])
      if (cost === Infinity) return 0
    }
    return Math.max(0, nearScore(cost, all, false, 0) - less)
  }
}

// ---- what past picks teach ----

// query → the keys picked for it
export type Picks = Record<string, Frecency>
const PICK_QUERIES = 200
const PICK_KEYS = 4
// a search made once a week is still a habit, so picks fade slower than use does
const PICK_HALF_LIFE = 30 * 24 * 60 * 60 * 1000
const PICKED = 36 // the most a pick adds
const ENOUGH = 1.5 // picks that count in full: one may be a slip, two are a habit

export function learn(picks: Picks, q: string, key: string, now: number): Picks {
  const query = fold(q.trim())
  if (!query) return picks
  const was = picks[query] ?? {}
  const keys = { ...was, [key]: { n: frecencyScore(was[key], now, PICK_HALF_LIFE) + 1, last: now } }
  const kept = Object.entries(keys).sort((a, b) => b[1].last - a[1].last).slice(0, PICK_KEYS)
  const { [query]: _, ...rest } = picks
  // the newest query goes last; the oldest fall off the front
  return Object.fromEntries([...Object.entries(rest).slice(-(PICK_QUERIES - 1)), [query, Object.fromEntries(kept)]])
}

// What picks add for a query, by key: up to PICKED when picked for this very query. It is shared
// out: picking one thing takes from the others picked for the same words, so a changed habit wins
// quickly. A pick for a longer query counts more the more of it is typed ("fire" while at "fir");
// one for a shorter query, at most half.
export function taught(q: string, picks: Picks, now: number): Map<string, number> {
  const out = new Map<string, number>()
  if (!q) return out
  for (const [query, keys] of Object.entries(picks)) {
    const towards = query.startsWith(q)
    if (!towards && !q.startsWith(query)) continue
    const alike = query === q ? 1 : towards ? 0.35 + (0.5 * q.length) / query.length : (0.5 * query.length) / q.length
    const weights = Object.entries(keys).map(([key, use]) => [key, frecencyScore(use, now, PICK_HALF_LIFE)] as const)
    const all = weights.reduce((sum, [, w]) => sum + w, 0)
    for (const [key, w] of weights) {
      if (w <= 0.05) continue
      out.set(key, Math.max(out.get(key) ?? 0, alike * PICKED * (w / all) * Math.min(1, w / ENOUGH)))
    }
  }
  return out
}

// What use adds to a match: what picks taught, and up to 8 for being used a lot (reorders a tier).
// Logarithmic, so an app used all day still leads one used twice.
export const boost = (key: string, store: Frecency, lessons: Map<string, number>, now: number): number =>
  Math.min(8, 2 * Math.log2(1 + frecencyScore(store[key], now))) + (lessons.get(key) ?? 0)

// ---- ranking ----

// `near`: only with a typo corrected
// `lean`: added to its score when competing for the top hit
export type Hit<T> = { item: T; score: number; near?: boolean; lean?: number }

// the best `max` of a source, and how many matched in all. `sure`: they are matches, not guesses;
// `real`: at least one is what was typed, not a typo or a chance; `near`: how many of `total` are typos
export type Ranked<T> = { hits: Hit<T>[]; total: number; sure?: boolean; real?: boolean; near?: number }

// Keeps the best `max` as it goes, so 10,000 files are never sorted. Equal scores keep the
// incoming order. Corrected typos are dropped once anything real matches, guesses (under SURE)
// once anything sure or corrected does.
export class Top<T> {
  private sure: Hit<T>[] = []
  private near: Hit<T>[] = []
  private loose: Hit<T>[] = []
  private nSure = 0
  private nNear = 0
  private nLoose = 0
  private readonly max: number
  /** something is what was typed: there is no need to look for typos */
  real = false
  constructor(max: number) {
    this.max = max
  }
  // `base`: the match alone (sure or a guess); `extra`: what use adds
  add(item: T, base: number, extra = 0) {
    if (base <= 0) return
    if (base >= SURE) {
      this.nSure++
      if (base >= REAL) this.real = true
      this.put(this.sure, { item, score: base + extra })
    } else {
      this.nLoose++
      if (!this.nSure) this.put(this.loose, { item, score: base + extra })
    }
  }
  /** a match with a typo corrected (`speller`); one item is added here or with `add`, or as a guess and here */
  addNear(item: T, base: number, extra = 0) {
    if (base <= 0 || this.real) return
    this.nNear++
    this.put(this.near, { item, score: base + extra, near: true })
  }
  private put(list: Hit<T>[], hit: Hit<T>) {
    if (list.length === this.max && hit.score <= list[list.length - 1].score) return
    let i = list.length
    while (i > 0 && list[i - 1].score < hit.score) i--
    list.splice(i, 0, hit)
    if (list.length > this.max) list.pop()
  }
  get ranked(): Ranked<T> {
    const { real, nSure, nNear } = this
    if (real || (nSure && !nNear)) return { hits: this.sure, total: nSure, sure: true, real, near: 0 }
    if (!nNear) return { hits: this.loose, total: this.nLoose, sure: false, real, near: 0 }
    const hits = [...this.sure, ...this.near].sort((a, b) => b.score - a.score).slice(0, this.max)
    return { hits, total: nSure + nNear, sure: nSure > 0, real, near: nNear }
  }
}

/** without its corrected typos, for when another source has what was typed */
export function withoutTypos<T>(r: Ranked<T>): Ranked<T> {
  return r.near ? { ...r, hits: r.hits.filter((h) => !h.near), total: r.total - r.near, near: 0 } : r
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
// whatever else matches.
export function sections<T>(pools: Pool<T>[], lead: T | null = null): Section<T>[] {
  let top = lead
  if (!top) {
    let best = 0
    for (const p of pools) {
      if (p.noTop) continue
      for (const h of p.hits) {
        const s = h.score + (p.lean ?? 0) + (h.lean ?? 0)
        if (s <= best) continue
        best = s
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

type Named = { name: string; risky?: boolean; also?: readonly string[] }

function typedInFull(q: string, item: Named): boolean {
  const typed = fold(q.trim())
  return fold(item.name) === typed || (item.also ?? []).includes(typed)
}

// The row selected for new results: the first, or none (-1) when that one ends the session and
// its name wasn't typed in full, so a quick Enter can't fire it.
export function firstSel(first: Named | undefined, q: string): number {
  if (!first) return -1
  return !first.risky || typedInFull(q, first) ? 0 : -1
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
