import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { staleRecords } from "./staleTrashModel.ts"

// Yazi 26.9.1 stays on "Loading…" for good when the Trash holds a record (`info/<name>.trashinfo`)
// without its item (`files/<name>`). Such a record can't restore anything, so it is dropped before
// Yazi opens the Trash. Only the home Trash: other disks keep their own.

const PRIO = GLib.PRIORITY_DEFAULT
const BATCH = 200

const children = (dir: Gio.File, attrs: string) =>
  new Promise<Gio.FileInfo[]>((ok, fail) =>
    // no links followed: a trashed link whose target is gone is still an item
    dir.enumerate_children_async(attrs, Gio.FileQueryInfoFlags.NOFOLLOW_SYMLINKS, PRIO, null, (_d, res) => {
      const all: Gio.FileInfo[] = []
      try {
        const en = dir.enumerate_children_finish(res)
        const next = () =>
          en.next_files_async(BATCH, PRIO, null, (_e, r) => {
            try {
              const some = en.next_files_finish(r)
              if (!some.length) return ok(all)
              all.push(...some)
              next()
            } catch (e) { fail(e) }
          })
        next()
      } catch (e) { fail(e) }
    }))

/** drop the records without an item; if either folder can't be read whole, nothing is touched */
export async function dropStaleRecords(trash = `${GLib.get_user_data_dir()}/Trash`) {
  const info = Gio.File.new_for_path(`${trash}/info`)
  if (!info.query_exists(null)) return // nothing was ever trashed
  const records = (await children(info, "standard::name,time::modified"))
    .map((i) => ({ name: i.get_name(), modified: i.get_attribute_uint64("time::modified") }))
  const files = new Set((await children(Gio.File.new_for_path(`${trash}/files`), "standard::name")).map((i) => i.get_name()))
  for (const name of staleRecords(records, files, Date.now() / 1000)) {
    console.log(`files: dropped a Trash record without its item: ${name}`)
    info.get_child(name).delete(null)
  }
}
