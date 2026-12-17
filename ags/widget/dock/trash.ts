import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { failureText } from "./trashModel.ts"

// The Trash: how many items are in it (every disk's, through gvfs `trash:///`), moving files there and
// emptying it. Nothing but `emptyTrash` deletes, and only the menu's confirmation calls that.

const SETTLE = 200 // ms: a burst of changes is one count
const PRIO = GLib.PRIORITY_DEFAULT
const ATTR = "trash::item-count"

const [trashCount, setCount] = createState(0)
export { trashCount }

let monitor: Gio.FileMonitor | null = null // kept here, or it is collected and goes quiet
let started = false
let complained = false
let timer = 0

const root = () => Gio.File.new_for_uri("trash:///")

/** count again; the last known number when the Trash can't be read */
export function countTrash(): Promise<number> {
  const dir = root()
  return new Promise((resolve) =>
    dir.query_info_async(ATTR, Gio.FileQueryInfoFlags.NONE, PRIO, null, (_s, r) => {
      try {
        setCount(dir.query_info_finish(r).get_attribute_uint32(ATTR))
      } catch (e) {
        if (!complained) console.error("dock: the Trash can't be read (is gvfs running?)", e)
        complained = true
      }
      resolve(trashCount.get())
    }),
  )
}

/** follow the Trash from now on; calling it again does nothing */
export function watchTrash() {
  if (started) return
  started = true
  // the first count also starts gvfs' trash service, so connecting to it below doesn't hold up the shell
  countTrash().then(() => {
    try {
      monitor = root().monitor_directory(Gio.FileMonitorFlags.NONE, null)
    } catch (e) {
      return console.error("dock: the Trash can't be watched", e)
    }
    monitor.connect("changed", () => {
      timer ||= GLib.timeout_add(PRIO, SETTLE, () => {
        timer = 0
        countTrash()
        return GLib.SOURCE_REMOVE
      })
    })
  })
}

const notify = (title: string, body: string) =>
  execAsync(["notify-send", "-a", "Trash", "-i", "user-trash", title, body]).catch(console.error)

const trash = (f: Gio.File) =>
  new Promise<void>((resolve, reject) =>
    f.trash_async(PRIO, null, (_s, r) => {
      try {
        f.trash_finish(r)
        resolve()
      } catch (e) {
        reject(e)
      }
    }),
  )

/** move files to the Trash; one that can't go there stays where it is, and the user is told */
export async function trashFiles(files: Gio.File[]) {
  const failed: string[] = []
  for (const f of files) {
    try {
      await trash(f)
    } catch (e) {
      console.error("dock: not moved to the Trash", e)
      failed.push(f.get_basename() ?? f.get_uri())
    }
  }
  if (failed.length) notify("Couldn't move to Trash", failureText(failed))
}

/** delete everything in the Trash, for good */
export const emptyTrash = () =>
  execAsync(["gio", "trash", "--empty"]).catch((e) => {
    console.error("dock: the Trash was not emptied", e)
    notify("Couldn't empty the Trash", "Some items may still be in it.")
  })
