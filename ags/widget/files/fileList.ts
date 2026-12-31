import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { execAsync } from "ags/process"
import { opened } from "../../service/opened"
import { FileIndex } from "./fileIndexModel.ts"
import { dropStaleRecords } from "./staleTrash.ts"

// Opening files and folders, and the list of everything under the home folder that the launcher
// searches. The list is kept in memory; `fd` refreshes it in the background.

const HOME = GLib.get_home_dir()
const INDEX = `${GLib.get_user_cache_dir()}/ags-files.txt`

// Yazi in its own kitty window; the class matches yazi-files.desktop (~/.config/yazi/applications).
// The variables are read by ~/.config/yazi/init.lua.
const yazi = (args: string[], ...env: string[]) =>
  execAsync(["setsid", "-f", "env", ...env, "kitty", "--class", "yazi-files", "yazi", ...args]).catch(console.error)

export const openPath = (path: string) => {
  if (GLib.file_test(path, GLib.FileTest.IS_DIR)) yazi([path])
  else {
    opened()
    execAsync(["xdg-open", path]).catch(console.error)
  }
}

export const showInFolder = (path: string) =>
  yazi([GLib.path_get_dirname(path)], `YAZI_REVEAL=${path}`)

export const openTrash = () =>
  dropStaleRecords().catch(console.error).then(() => yazi([], "YAZI_TRASH=1"))

// ---- the list ----

let index = new FileIndex()
let text = ""
export const fileIndex = () => index
// nothing to search yet: the first `fd` run ever, or the cached list is still being read
export const isIndexing = () => index.size === 0 && run !== null

const read = (path: string) =>
  new Promise<string>((ok, fail) =>
    Gio.File.new_for_path(path).load_contents_async(null, (f, res) => {
      try { ok(new TextDecoder().decode(f!.load_contents_finish(res)[1])) } catch (e) { fail(e) }
    }))

// swaps the new list in once it's whole; built in idle steps of 1-4ms, so typing never waits for it
async function load() {
  const next = await read(INDEX)
  if (next === text) return
  const steps = FileIndex.build(next, HOME)
  index = await new Promise<FileIndex>((ok, fail) =>
    GLib.idle_add(GLib.PRIORITY_LOW, () => {
      try {
        const s = steps.next()
        if (!s.done) return GLib.SOURCE_CONTINUE
        ok(s.value)
      } catch (e) { fail(e) }
      return GLib.SOURCE_REMOVE
    }))
  text = next
}

const fd = () =>
  execAsync([
    "sh", "-c",
    // sorted: equal matches keep one order from run to run, and an unchanged list is seen as such
    'fd --type f --type d -E node_modules . "$HOME" | LC_ALL=C sort > "$1.tmp" && mv "$1.tmp" "$1"',
    "sh", INDEX,
  ])

// one run at a time; callers that ask while it runs share it
let run: Promise<void> | null = null
export const indexFiles = (): Promise<void> =>
  (run ??= fd().then(load).catch(console.error).finally(() => { run = null }))

// at startup: the last list, or a first one
export const warmIndex = () =>
  (run ??= load().catch(() => fd().then(load)).catch(console.error).finally(() => { run = null }))
