// The file list in memory: what `fd` found under the home folder, searched on every keystroke.
// Pure (no GTK) so it can be unit tested; fileList.ts loads it.
import { Top, codeLean, fold, letters, pathSpeller, scoreFile, speller, SURE, type Ranked } from "../launcher/searchModel.ts"

export type Found = { path: string; dir: boolean }

// lines folded per step: one step is a small part of a frame
const STEP = 1500
// fewer letters are close to some name in any long list
const TYPO_MIN = 4

export class FileIndex {
  private paths: string[] = []
  private dirs: boolean[] = []
  // folded: the name, and the path below the home folder (so "home" doesn't match everything)
  private names: string[] = []
  private rel: string[] = []
  // the folder part of `rel`, one string per folder
  private folders: string[] = []
  // the letters in each name
  private has: number[] = []

  get size() {
    return this.paths.length
  }

  // reads `fd`'s output (a folder ends in "/") a step at a time; the list is empty until the last one
  static *build(text: string, home: string): Generator<void, FileIndex> {
    const out = new FileIndex()
    const lines = text.split("\n")
    const folders = new Map<string, string>()
    for (let i = 0; i < lines.length; i++) {
      if (i % STEP === STEP - 1) yield
      const line = lines[i]
      if (!line) continue
      const dir = line.endsWith("/")
      const path = dir ? line.slice(0, -1) : line
      const low = fold(path.startsWith(home + "/") ? path.slice(home.length + 1) : path)
      out.paths.push(path)
      out.dirs.push(dir)
      out.rel.push(low)
      const cut = low.lastIndexOf("/") + 1
      const name = low.slice(cut)
      out.names.push(name)
      out.has.push(letters(name))
      const folder = low.slice(0, cut)
      if (!folders.has(folder)) folders.set(folder, folder)
      out.folders.push(folders.get(folder)!)
    }
    return out
  }

  static from(text: string, home: string): FileIndex {
    const steps = FileIndex.build(text, home)
    for (;;) {
      const s = steps.next()
      if (s.done) return s.value
    }
  }

  // the best `max` for a folded query. `inPaths`: folder names count too. `only`: an ending (".pdf").
  // `recent`: what recent use adds, by path
  search(q: string, max: number, { inPaths = false, only = "", recent }: { inPaths?: boolean; only?: string; recent?: Map<string, number> } = {}): Ranked<Found> {
    const top = new Top<number>(max)
    const { names, rel, paths } = this
    for (let i = 0; i < names.length; i++) {
      if (only && !names[i].endsWith(only)) continue
      const s = scoreFile(q, names[i], rel[i], inPaths)
      if (s > 0) top.add(i, s, (recent?.get(paths[i]) ?? 0) + codeLean(q, names[i]))
    }
    // nothing is called that: look again for what was likely meant
    if (!top.real && q.length >= TYPO_MIN) {
      const inPath = inPaths ? pathSpeller(q) : null
      const inName = speller(q)
      for (let i = 0; i < names.length; i++) {
        if (only && !names[i].endsWith(only)) continue
        const s = inPath ? inPath(names[i], this.folders[i], this.has[i]) : inName(names[i])
        if (s > SURE && scoreFile(q, names[i], rel[i], inPaths) < SURE) top.addNear(i, s, (recent?.get(paths[i]) ?? 0) + codeLean(q, names[i]))
      }
    }
    const { hits, ...rest } = top.ranked
    return { ...rest, hits: hits.map((h) => ({ score: h.score, near: h.near, item: { path: paths[h.item], dir: this.dirs[h.item] } })) }
  }
}
