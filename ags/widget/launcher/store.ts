import GLib from "gi://GLib"
import { debounced, readText, saveText } from "../../service/stateFile"
import { bump, frecencyScore, type Frecency } from "./model"
import { boost, fold, learn, remember, taught, type Picks } from "./searchModel"

// What the launcher remembers: how often things are opened, and what was picked for which search.
// Read once at startup, then kept in memory.

const CACHE = GLib.get_user_cache_dir()
const USE = `${CACHE}/ags-launcher.json` // also read by the dock's first run (dock/store.ts)
const RECALL = `${CACHE}/ags-launcher-recall.json`

function load<T extends object>(path: string, empty: T): T {
  try {
    const v = JSON.parse(readText(path) ?? "")
    return v && typeof v === "object" && !Array.isArray(v) ? { ...empty, ...v } : empty
  } catch {
    return empty
  }
}

let use: Frecency = load(USE, {})
const recall = load<{ picks: Picks; history: string[] }>(RECALL, { picks: {}, history: [] })

const saveUse = debounced(() => saveText(USE, JSON.stringify(use), "launcher"))
const saveRecall = debounced(() => {
  if (saveText(RECALL, JSON.stringify(recall), "launcher")) GLib.chmod(RECALL, 0o600)
})

/** opened: `key` counts it as used, `id` as the answer to `q` */
export function picked(q: string, id: string, key?: string) {
  const now = Date.now()
  if (key) {
    use = bump(use, key, now)
    saveUse()
  }
  if (q.trim()) {
    recall.picks = learn(recall.picks, q, id, now)
    saveRecall()
  }
}

/** a search that led somewhere; never a command or anything about the clipboard (the caller's part) */
export function searched(q: string) {
  recall.history = remember(recall.history, q)
  saveRecall()
}
export const searches = (): string[] => recall.history

/** what past use adds to a match for `q`; one per search, so it reads the clock and the picks once.
 * `known`: the keys picks for `q`, or for a longer or shorter form of it, say something about */
export function booster(q: string): { of: (id: string) => number; known: Iterable<string> } {
  const now = Date.now()
  const lessons = taught(fold(q.trim()), recall.picks, now)
  return { of: (id) => boost(id, use, lessons, now), known: lessons.keys() }
}

export const usedScore = (key: string, now = Date.now()) => frecencyScore(use[key], now)
export const useStore = () => use
