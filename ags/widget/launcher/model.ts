// Query parsing, calc detection, emoji search and frecency for the launcher.
// Pure (no GTK) so it can be unit tested.

// One result row. Built by Launcher.tsx and actions.ts.
export type Item = {
  // frecency id, e.g. app:firefox.desktop or emoji:🔥
  key?: string
  name: string
  description?: string | null
  iconName?: string | null
  // text shown in the tile instead of an icon
  glyph?: string
  // Material Symbols name shown in the tile instead of an icon
  symbol?: string
  // 0..1: a small level meter previewing the result (volume, brightness)
  level?: number
  // what Enter does, shown on the selected row ("Start", "Cancel"); bare ↵ when unset
  hint?: string
  // none = an informational row: Enter and click do nothing
  launch?: () => unknown
  // Shift+Enter, and its label next to the ↵ hint ("Done")
  alt?: () => unknown
  altHint?: string
  // Alt+Enter, and its label
  extra?: () => unknown
  extraHint?: string
  // other words it's found by, folded ("reboot" for Restart)
  also?: string[]
  // ends the session: never the top hit, and only preselected when its name is typed in full
  risky?: boolean
  // asked before `launch`: false = not yet, the row now says what a second Enter does
  confirm?: () => boolean
  // two lines: the description shows under the name (the top hit and file rows always do)
  tall?: boolean
  // ← and → change its level by this many steps, in place
  adjust?: (steps: number) => void
  // a switch on the right: Enter flips it (with `stay`)
  on?: boolean
  // small text on the right
  side?: string
  // reads what changes while the row is on screen (a countdown), once a second
  live?: () => void
  // a clipboard image's id: its thumbnail is the icon
  thumb?: string
  // Shift+Delete
  remove?: () => unknown
  // a file or folder path: the row shows its icon and the preview pane shows it
  preview?: string
  // a folder (with `preview`); read from the disk when not given
  dir?: boolean
  // Enter keeps the launcher open (a switch, a past search)
  stay?: boolean
}

// "all" searches everything; the others are one source each
export type Mode = "all" | "apps" | "files" | "actions" | "clips" | "pdfs" | "calc" | "emoji" | "shell"

const PREFIXES: Record<string, Mode> = { "=": "calc", ":": "emoji", ">": "shell", "/": "files", ",": "pdfs" }

// A mode prefix at the start of the text (typed, pasted or prefilled): the launcher switches to
// the mode and keeps the rest as the query. Only the start is trimmed: the rest is
// still being typed.
export function takeMode(text: string): { mode: Mode; rest: string } | null {
  const t = text.trimStart()
  const mode = PREFIXES[t[0]]
  return mode ? { mode, rest: t.slice(1).trimStart() } : null
}

const MATH_WORDS = /\b(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|floor|ceil|round|pi|e)\b/gi
const MATH_FUNC = /\b(sqrt|cbrt|sin|cos|tan|asin|acos|atan|log|ln|exp|abs|floor|ceil|round)\s*\(/i
const CONVERSION = /^\d[\d.,]*\s*[a-z°%$€£₹][a-z°%/²³]*\s+(to|in)\s+[a-z°%$€£₹][a-z°%/²³]*$/i

// Decides whether the main search should also show a calc row. qalc turns plain
// words into nonsense units, so this must stay strict.
export function looksLikeMath(q: string): boolean {
  const t = q.trim()
  if (!t) return false
  if (CONVERSION.test(t)) return true
  const rest = t.replace(MATH_WORDS, "1")
  if (!/^[\s\d.,+\-*/^%()!]+$/.test(rest)) return false
  return MATH_FUNC.test(t) || /[\d)]\s*[+\-*/^%]\s*[\d(.\-]/.test(rest)
}

// qalc splits `5 km to mi` into `3 mi + 188 yd + ...`; a `-` before the target
// unit turns that off. "in" means inches to qalc, so it is rewritten to "to".
export function qalcExpr(q: string): string {
  const t = q.trim()
  const m = t.match(/^(\d[\d.,]*\s*[a-z°%$€£₹][a-z°%/²³]*)\s+(?:to|in)\s+([a-z°%$€£₹][a-z°%/²³]*)$/i)
  return m ? `${m[1]} to -${m[2]}` : t
}

// Plain arithmetic, worked out here so the answer is there with the keystroke; anything else (units,
// functions, percentages, decimal commas) is null and goes to qalc. Same rules as qalc: a minus binds
// looser than a power (-2^2 = -4), powers group to the right.
export function arithmetic(q: string): string | null {
  const t = q.replace(/\s+/g, "").replace(/\*\*/g, "^")
  if (!/^[\d.+\-*/^()]+$/.test(t) || !/\d/.test(t)) return null
  let i = 0
  const sum = (): number => {
    let v = product()
    while (t[i] === "+" || t[i] === "-") v = t[i++] === "+" ? v + product() : v - product()
    return v
  }
  const product = (): number => {
    let v = signed()
    while (t[i] === "*" || t[i] === "/") v = t[i++] === "*" ? v * signed() : v / signed()
    return v
  }
  const signed = (): number => (t[i] === "-" ? (i++, -signed()) : t[i] === "+" ? (i++, signed()) : power())
  const power = (): number => {
    const v = atom()
    return t[i] === "^" ? (i++, Math.pow(v, signed())) : v
  }
  const atom = (): number => {
    if (t[i] === "(") {
      i++
      const v = sum()
      return t[i++] === ")" ? v : NaN
    }
    const m = t.slice(i).match(/^(\d+\.?\d*|\.\d+)/)
    if (!m) return NaN
    i += m[0].length
    return +m[0]
  }
  const v = sum()
  // unfinished or odd input, and sizes where the two would write the number differently
  if (i !== t.length || !Number.isFinite(v) || Math.abs(v) >= 1e10 || (v !== 0 && Math.abs(v) < 1e-4)) return null
  return String(+v.toPrecision(10))
}

// null = nothing worth showing (empty, an error, or just the input echoed back)
export function cleanCalc(input: string, output: string): string | null {
  const out = output.trim()
  if (!out || /^(error|warning)\b/i.test(out)) return null
  const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase()
  if (norm(out) === norm(input)) return null
  return out
}

export type Emoji = { glyph: string; name: string; keywords: string }

// One entry per line: glyph<TAB>name<TAB>keywords. Blank and "# " lines are
// skipped (a bare # is the keycap emoji's glyph).
export function parseEmojiData(tsv: string): Emoji[] {
  const out: Emoji[] = []
  for (const line of tsv.split("\n")) {
    if (!line.trim() || line.startsWith("# ")) continue
    const [glyph, name, keywords = ""] = line.split("\t")
    if (glyph && name) out.push({ glyph, name, keywords })
  }
  return out
}

// exact name, then name prefix, then word prefix, then keyword; stable within a tier
export function searchEmoji(list: Emoji[], q: string, max: number): Emoji[] {
  const needle = q.trim().toLowerCase()
  if (!needle) return list.slice(0, max)
  const scored: { e: Emoji; tier: number }[] = []
  for (const e of list) {
    const name = e.name.toLowerCase()
    let tier = -1
    if (name === needle) tier = 0
    else if (name.startsWith(needle)) tier = 1
    else if (name.split(/[\s_-]+/).some((w) => w.startsWith(needle))) tier = 2
    else if (e.keywords.toLowerCase().includes(needle)) tier = 3
    if (tier >= 0) scored.push({ e, tier })
  }
  return scored
    .sort((a, b) => a.tier - b.tier)
    .slice(0, max)
    .map((s) => s.e)
}

export type Frecency = Record<string, { n: number; last: number }>

const HALF_LIFE_MS = 3 * 24 * 60 * 60 * 1000

export function bump(store: Frecency, key: string, now: number): Frecency {
  // the old count fades first: one use after a year away doesn't bring all of it back
  return { ...store, [key]: { n: frecencyScore(store[key], now) + 1, last: now } }
}

export function frecencyScore(entry: { n: number; last: number } | undefined, now: number, halfLife = HALF_LIFE_MS): number {
  if (!entry) return 0
  return entry.n * Math.pow(0.5, Math.max(0, now - entry.last) / halfLife)
}

// Stable sort by frecency; ties keep the incoming order. Only the first
// `window` items are reordered, so fuzzy-match order still dominates.
export function rank<T>(
  items: T[],
  store: Frecency,
  now: number,
  keyOf: (item: T) => string,
  window = items.length,
): T[] {
  const head = items
    .slice(0, window)
    .map((item, i) => ({ item, i, s: frecencyScore(store[keyOf(item)], now) }))
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.item)
  return head.concat(items.slice(window))
}

// The footer names the selected row's keys (one place for every mode, P8). Listed in key order:
// ↵ first, then ⇧↵, then Alt↵.
export type FooterAction = { label: string; keys: string }
export function footerActions(item?: Item | null): FooterAction[] {
  if (!item) return []
  const out: FooterAction[] = []
  if (item.adjust) out.push({ label: "Adjust", keys: "← →" })
  if (item.launch) out.push({ label: item.hint ?? "Open", keys: "↵" })
  if (item.alt) out.push({ label: item.altHint ?? "Alternate", keys: "⇧↵" })
  if (item.extra) out.push({ label: item.extraHint ?? "More", keys: "Alt↵" })
  if (item.remove) out.push({ label: "Delete", keys: "⇧Del" })
  return out
}
