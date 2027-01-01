import Apps from "gi://AstalApps"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import { timeout } from "ags/time"
import { opened } from "../../service/opened"
import { fileIndex, isIndexing, openPath, showInFolder } from "../files/fileList.ts"
import { type Found } from "../files/fileIndexModel.ts"
import { clipItems, clipsFailed } from "../clipboard/clips"
import { liveActions, refreshActions, typedActions } from "./actions"
import emojiTsv from "./emojiData"
import { isPdf, kindOf, matchRecent, mergePaths, whenText, type Recent } from "./filesModel"
import { arithmetic, looksLikeMath, parseEmojiData, rank, searchEmoji, type Emoji, type Item, type Mode } from "./model"
import { addRecent, listRecent } from "./preview"
import { fileLean, fold, kindWords, OWN_WORD, riskyLean, scoreAny, sections, speller, SURE, Top, withoutTypos, type Hit, type Pool, type Ranked, type Section } from "./searchModel"
import { booster, searches, usedScore, useStore } from "./store"
import { cleanName } from "../common/appIconModel.ts"
import { tileName } from "../common/appIcon"

// What each mode lists for a query. Everything here answers at once from memory; a sum that needs
// qalc is the one late answer (Launcher.tsx › calc).

const MAX = 40 // rows in a list
const RECENT_MAX = 200
const RECENT_PDFS = 5 // PDFs with nothing typed: a short list, so there is little to scan
const MOST_USED = 6 // one line of the grid

/** a row's identity across searches (two files can share a name) */
export const idOf = (a?: Item) => a?.preview ?? a?.key ?? a?.name

export const copy = (text: string) => execAsync(["wl-copy", text]).catch(console.error)

// ---- apps ----

type App = { item: Item; name: string; also: string[]; kinds: string[] }
let apps: App[] = []
const registry = new Apps.Apps()

function readApps() {
  apps = registry.list
    .map((a): App => ({
      name: fold(a.name),
      also: [a.description, a.executable?.split(" ")[0].split("/").pop(), a.entry?.replace(/\.desktop$/, ""), ...(a.keywords ?? [])]
        .filter((s): s is string => !!s)
        .map(fold),
      kinds: kindWords(a.categories ?? []),
      item: { key: `app:${a.entry}`, name: cleanName(a.name, a.entry), description: a.description || "Application", get iconName() { return tileName(a.entry, a.iconName) }, launch: () => { opened(); a.launch() } },
    }))
    .sort((a, b) => a.name.localeCompare(b.name))
}

// the monitors live as long as the shell, so they're kept here from GC
const monitors: Gio.FileMonitor[] = []

/** rescans when a .desktop file is added, removed or edited, never on open; `changed` runs after */
export function watchApps(changed: () => void) {
  readApps()
  let pending: ReturnType<typeof timeout> | null = null
  const dirs = [GLib.get_user_data_dir(), ...GLib.get_system_data_dirs()].map((d) => `${d}/applications`)
  for (const dir of new Set(dirs)) {
    if (!GLib.file_test(dir, GLib.FileTest.IS_DIR)) continue
    const mon = Gio.File.new_for_path(dir).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null)
    mon.connect("changed", () => {
      // an install touches many files at once: rescan once it settles
      pending?.cancel()
      pending = timeout(500, () => {
        pending = null
        registry.reload()
        readApps()
        changed()
      })
    })
    monitors.push(mon)
  }
}

// adds an app or action (`own`: the words for it that we chose) by what was typed or, failing that, by what was likely meant
function match(top: Top<Item>, item: Item, q: string, name: string, also: string[] | undefined, typo: ReturnType<typeof speller>, extra: (id: string) => number, own?: string[]) {
  const s = Math.max(scoreAny(q, name, also), own ? scoreAny(q, name, own, OWN_WORD) : 0)
  const near = s < SURE && !top.real ? typo(name, also) : 0
  if (near) top.addNear(item, near, extra(item.key!))
  else if (s > 0) top.add(item, s, extra(item.key!))
}

function findApps(q: string, max: number, extra: (id: string) => number): Ranked<Item> {
  const top = new Top<Item>(max)
  const query = fold(q)
  const typo = speller(query)
  for (const a of apps) match(top, a.item, query, a.name, a.also, typo, extra, a.kinds)
  return top.ranked
}

function appGrid(q: string): Section<Item>[] {
  if (q) {
    const items = findApps(q, apps.length, booster(q).of).hits.map((h) => h.item)
    return items.length ? [{ head: "Apps", items, grid: true }] : []
  }
  const now = Date.now()
  const used = apps
    .map((a) => ({ a, s: usedScore(a.item.key!, now) }))
    .filter((x) => x.s > 0.05)
    .sort((a, b) => b.s - a.s)
    .slice(0, MOST_USED)
    .map((x) => x.a.item)
  const rest = apps.map((a) => a.item).filter((i) => !used.includes(i))
  return [
    ...(used.length ? [{ head: "Most used", items: used, grid: true }] : []),
    { head: "All apps", items: rest, grid: true },
  ]
}

// ---- files ----

// GTK's recent files, newest first: read when they change, not on open
let recent: Recent[] | null = null
let lift = new Map<string, number>()
Gtk.RecentManager.get_default().connect("changed", () => (recent = null))

function recents(): Recent[] {
  if (!recent) {
    recent = listRecent(RECENT_MAX)
    // a recent file climbs past equal names, the newest by the most
    lift = new Map(recent.map((r, i) => [r.path, 8 * 0.95 ** i]))
  }
  return recent
}

// rows are kept while the launcher is open: each costs a stat for its date once shown
const rows = new Map<string, Item>()
export const forgetRows = () => rows.clear()

const modified = (path: string) => {
  try {
    const info = Gio.File.new_for_path(path).query_info("time::modified", Gio.FileQueryInfoFlags.NONE, null)
    return info.get_attribute_uint64("time::modified") * 1000
  } catch {
    return 0
  }
}

function fileItem(path: string, dir = GLib.file_test(path, GLib.FileTest.IS_DIR)): Item {
  const had = rows.get(path)
  if (had) return had
  const name = GLib.path_get_basename(path)
  // read when a row first shows it: most of a long list is never looked at
  let about: string | null = null
  const describe = () => {
    const when = modified(path)
    const type = dir ? "" : Gio.content_type_get_description(Gio.content_type_guess(path, null)[0])
    return [kindOf(name, dir, type), when ? whenText(when, Date.now()) : ""].filter(Boolean).join(" · ")
  }
  const item: Item = {
    name,
    get description() { return (about ??= describe()) },
    preview: path,
    dir,
    hint: "Open",
    launch: () => { addRecent(path); openPath(path) },
    altHint: "Show in folder",
    alt: () => showInFolder(path),
  }
  rows.set(path, item)
  return item
}

function findFiles(q: string, max: number, opts: { inPaths?: boolean; only?: string } = {}): Ranked<Found> {
  recents()
  // only files picked for this very query or opened lately gain anything, so look those up first
  const extra = new Map(lift)
  const { of, known } = booster(q)
  for (const path of known) extra.set(path, (lift.get(path) ?? 0) + of(path))
  return fileIndex().search(fold(q), max, { ...opts, recent: extra })
}

function fileList(q: string, pdfs: boolean): Section<Item>[] {
  const pool = pdfs ? recents().filter((r) => isPdf(r.path)) : recents()
  if (!q) {
    // the recent list can hold one file under two spellings of its address: merging drops the repeat
    const paths = mergePaths(pool.map((r) => r.path), [], pdfs ? RECENT_PDFS : MAX)
    return paths.length ? [{ head: pdfs ? "Recent PDFs" : "Recent", items: paths.map((p) => fileItem(p)) }] : []
  }
  const found = findFiles(q, MAX, { inPaths: true, only: pdfs ? ".pdf" : "" }).hits.map((h) => h.item)
  const dirs = new Map(found.map((f) => [f.path, f.dir]))
  // recent files the index doesn't hold (another disk, a hidden folder) come last
  const paths = mergePaths([...dirs.keys()], matchRecent(pool, q, MAX).map((r) => r.path), MAX)
  return paths.length ? [{ head: pdfs ? "PDFs" : "Files", items: paths.map((p) => fileItem(p, dirs.get(p))) }] : []
}

// ---- sums, emoji, commands ----

export const calcItem = (q: string, result: string): Item => ({
  name: result,
  description: q,
  iconName: "accessories-calculator",
  hint: "Copy",
  launch: () => copy(result),
  altHint: "Copy with sum",
  alt: () => copy(`${q} = ${result}`),
})

const EMOJI = parseEmojiData(emojiTsv)
const emojiItem = (e: Emoji): Item => ({
  key: `emoji:${e.glyph}`,
  name: e.name,
  glyph: e.glyph,
  hint: "Copy",
  launch: () => copy(e.glyph),
})

function nearEmoji(q: string): Emoji[] {
  const top = new Top<Emoji>(MAX)
  const typo = speller(fold(q))
  for (const e of EMOJI) top.addNear(e, typo(fold(e.name)))
  return top.ranked.hits.map((h) => h.item)
}

// setsid -f detaches the command so it outlives the launcher and execAsync returns at once
const runDetached = (cmd: string) =>
  execAsync(["setsid", "-f", "sh", "-c", cmd]).catch(console.error)
const runInTerminal = (cmd: string) =>
  execAsync(["setsid", "-f", "kitty", "--hold", "sh", "-c", cmd]).catch(console.error)

const shellItem = (cmd: string): Item => ({
  name: `Run ${cmd}`,
  description: "In the background",
  iconName: "kitty",
  hint: "Run",
  launch: () => runDetached(cmd),
  altHint: "Run in terminal",
  alt: () => runInTerminal(cmd),
})

// ---- everything ----

function findActions(q: string, extra: (id: string) => number): Ranked<Item> {
  const top = new Top<Item>(MAX)
  const query = fold(q)
  for (const a of typedActions(q)) top.add(a, 100)
  const typo = speller(query)
  for (const a of liveActions()) match(top, a, query, fold(a.name), a.also, typo, extra, a.also)
  return top.ranked
}

function everything(q: string, sum: Item | null, changed: () => void): Section<Item>[] {
  if (!q) return []
  const extra = booster(q).of
  const pool = (mode: Mode | string, head: string, r: Ranked<Item>, show: number, rest: Partial<Pool<Item>> = {}): Pool<Item> =>
    ({ mode, head, show, ...r, ...rest })
  // among 10,000 names some always have the letters in order: such guesses are only for files mode
  const found = findFiles(q, 4)
  const guessed: Ranked<Found> = found.sure || found.near ? found : { hits: [], total: 0 }
  // an app or action by what was typed: nobody meant a typo then. A file isn't enough to say so:
  // among so many, one is likely called "zne" something
  let appHits = findApps(q, 4, extra)
  let actionHits = findActions(q, extra)
  const meant = appHits.real || actionHits.real
  if (meant) [appHits, actionHits] = [withoutTypos(appHits), withoutTypos(actionHits)]
  const files = meant ? withoutTypos(guessed) : guessed
  const fileHits = files.hits.map((h): Hit<Item> => {
    const item = fileItem(h.item.path, h.item.dir)
    return { score: h.score, item, lean: fileLean(fold(q), item.name) }
  })
  const rivals = [...appHits.hits, ...actionHits.hits]
  const acts = actionHits.hits.map((h) => ({ ...h, lean: riskyLean(q, h.item, rivals) }))
  const clips = clipItems(q, 2, changed)
  return sections<Item>([
    pool("apps", "Apps", appHits, 3),
    pool("actions", "Actions", { ...actionHits, hits: acts }, 3),
    pool("files", "Files", { total: files.total, hits: fileHits }, 3),
    pool("clips", "Clipboard", { total: clips.total, hits: clips.items.map((item) => ({ item, score: 1 })) }, 2, { noTop: true }),
  ], sum)
}

/** does `q` want a sum on top? `now`: the answer, when it needs no qalc */
export function sumFor(mode: Mode, q: string): { now: string | null } | null {
  if (!q || (mode !== "calc" && !(mode === "all" && looksLikeMath(q)))) return null
  return { now: arithmetic(q) }
}

/** past searches, newest first; `go` runs one again */
export const pastSearches = (go: (q: string) => void): Section<Item>[] => {
  const items = searches().map((q): Item => ({ name: q, symbol: "history", hint: "Search", stay: true, launch: () => go(q) }))
  return items.length ? [{ head: "Recent searches", items }] : []
}

/** the sections for a mode and query; `sum` is the calculator's row, if there is one. `changed` runs
 * when a row removes itself */
export function resultsFor(mode: Mode, q: string, sum: Item | null, changed: () => void): Section<Item>[] {
  switch (mode) {
    case "all": return everything(q, sum, changed)
    case "apps": return appGrid(q)
    case "files": return fileList(q, false)
    case "pdfs": return fileList(q, true)
    case "actions": {
      const items = q ? findActions(q, booster(q).of).hits.map((h) => h.item) : liveActions()
      return items.length ? [{ head: "Actions", items }] : []
    }
    case "clips": {
      // beside the preview every row has two lines
      const items = clipItems(q, MAX, changed).items.map((i) => ({ ...i, tall: true }))
      return items.length ? [{ head: "Clipboard", items }] : []
    }
    case "calc": return sum ? [{ items: [sum], big: true }] : []
    case "shell": return q ? [{ items: [shellItem(q)], big: true }] : []
    case "emoji": {
      // with no query, the most used first; otherwise the match tiers stay
      const found = searchEmoji(EMOJI, q, MAX)
      const hits = (found.length ? found : nearEmoji(q)).map(emojiItem)
      const items = rank(hits, useStore(), Date.now(), (i) => i.key!, q ? 0 : hits.length)
      return items.length ? [{ head: "Emoji", items }] : []
    }
  }
}

/** what to say when a mode has nothing to list: symbol, line, second line; null = stay compact */
export function emptyText(mode: Mode, q: string): [string, string, string] | null {
  if (q) {
    if ((mode === "files" || mode === "pdfs") && isIndexing()) return ["hourglass_empty", "Indexing your files", "Matches show up as soon as it's done"]
    return ["search_off", `No results for “${q}”`, mode === "all" ? "Try fewer letters" : "Backspace in an empty field searches everything"]
  }
  if (mode === "clips") return clipsFailed() ? ["error", "The clipboard history isn't available", "cliphist didn't answer"] : ["content_paste", "Nothing copied yet", "What you copy shows up here"]
  if (mode === "files") return ["history", "No recent files yet", "Type to search your home folder"]
  if (mode === "pdfs") return ["history", "No recent PDFs yet", "Type to search your home folder"]
  return null
}

/** at startup, while the shell is idle: what the first search would otherwise read */
export function warmSources() {
  recents()
  refreshActions() // some actions are only listed once their state is known
  // first pages of PDFs not looked at for a month
  execAsync(["find", `${GLib.get_user_cache_dir()}/ags-pdf`, "-name", "*.png", "-mtime", "+30", "-delete"]).catch(() => {})
}
