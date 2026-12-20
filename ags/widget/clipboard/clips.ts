import { Gdk, Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import Gio from "gi://Gio"
import { imageVisual, loadImage, pane, textBox } from "../launcher/preview"
import { type Item } from "../launcher/model"
import { CUT, findClips, parseClips, type Clip } from "./clipsModel"

// The clipboard history for the launcher: cliphist's list in memory, thumbnails, copy and delete.

const CACHE = `${GLib.get_user_cache_dir()}/ags-clip`
// a row's picture is 32px; stored at 2x so it stays sharp on scaled outputs
const THUMB = 64
const TEXT_MAX = 6000 // characters in the preview: more than the pane can show
GLib.mkdir_with_parents(CACHE, 0o700)

let clips: Clip[] = []
let failed = false
export const clipsFailed = () => failed

/** reads the history again; resolves true when it changed */
export async function loadClips(): Promise<boolean> {
  const was = clips.map((c) => c.id).join()
  try {
    clips = parseClips(await execAsync(["cliphist", "-preview-width", String(CUT), "list"]))
    failed = false
    prune()
  } catch {
    clips = []
    failed = true
  }
  return was !== clips.map((c) => c.id).join()
}

const thumbPath = (id: string) => `${CACHE}/s${id}.png`
const decode = (id: string, path: string) => execAsync(["sh", "-c", 'cliphist decode "$1" > "$2"', "sh", id, path])

// One at a time: a screenful of images would otherwise start a process each in the same frame.
// The full image would be megabytes on disk and a huge texture for a small tile: only the thumbnail stays.
let queue: Promise<unknown> = Promise.resolve()
const pending = new Map<string, Promise<string>>()
export function thumb(id: string): Promise<string> {
  const out = thumbPath(id)
  if (GLib.file_test(out, GLib.FileTest.EXISTS)) return Promise.resolve(out)
  const had = pending.get(id)
  if (had) return had
  const raw = `${CACHE}/raw-${id}`
  const make = async () => {
    try {
      await decode(id, raw)
      const [, w, h] = GdkPixbuf.Pixbuf.get_file_info(raw)
      if (!w || !h) throw new Error(`clipboard ${id}: not an image`)
      const s = Math.min(1, Math.max(THUMB / w, THUMB / h))
      const pb = GdkPixbuf.Pixbuf.new_from_file_at_scale(raw, Math.ceil(w * s), Math.ceil(h * s), false)
      // written, then renamed: an interrupted save never leaves half a thumbnail
      pb.savev(`${raw}.png`, "png", [], [])
      GLib.rename(`${raw}.png`, out)
      return out
    } finally {
      GLib.unlink(raw)
      pending.delete(id)
    }
  }
  const job = queue.then(make)
  queue = job.catch(() => {})
  pending.set(id, job)
  return job
}

// thumbnails of entries cliphist no longer has, and temp files a crash left behind
function prune() {
  const keep = new Set(clips.filter((c) => c.kind === "image").map((c) => `s${c.id}.png`))
  try {
    const d = GLib.Dir.open(CACHE, 0)
    for (let n = d.read_name(); n; n = d.read_name())
      if (!keep.has(n) && !(/^(raw|view)-/.test(n) && (pending.size || viewing))) GLib.unlink(`${CACHE}/${n}`)
  } catch (e) {
    console.error("clipboard cache:", e)
  }
}

const SYMBOL = { text: "sticky_note", link: "sticky_note", binary: "draft", image: undefined }

const clipItem = (c: Clip, removed: () => void): Item => ({
  key: `clip:${c.id}`,
  name: c.name,
  description: c.about,
  symbol: SYMBOL[c.kind],
  thumb: c.kind === "image" ? c.id : undefined,
  tall: c.kind === "image",
  hint: "Copy",
  launch: () => execAsync(["sh", "-c", 'cliphist decode "$1" | wl-copy', "sh", c.id]).catch(console.error),
  remove: () => {
    // by id: the history may have been read again since this row was made
    clips = clips.filter((x) => x.id !== c.id)
    execAsync(["sh", "-c", 'printf "%s\\n" "$1" | cliphist delete', "sh", c.line])
      .then(() => GLib.unlink(thumbPath(c.id)))
      .catch(console.error)
    removed()
  },
})

export function clipItems(q: string, max: number, removed: () => void): { items: Item[]; total: number } {
  const { hits, total } = findClips(clips, q, max)
  return { items: hits.map((c) => clipItem(c, removed)), total }
}

let viewing = 0
/** the preview pane for one entry (`key` of its row) */
export async function clipPreview(key: string, scale: number, cancel: Gio.Cancellable): Promise<Gtk.Widget> {
  const c = clips.find((x) => `clip:${x.id}` === key)
  if (!c) throw new Error(`${key} is gone`)
  if (c.kind === "image") {
    const raw = `${CACHE}/view-${c.id}`
    viewing++
    try {
      await decode(c.id, raw)
      const img = await loadImage(raw, scale, cancel)
      return pane(imageVisual(img.tex as Gdk.Texture, img.small), c.name, [c.about])
    } finally {
      viewing--
      GLib.unlink(raw)
    }
  }
  if (c.kind === "binary") return pane(textBox("No preview"), c.name, [c.about])
  const text = await execAsync(["sh", "-c", 'cliphist decode "$1" | head -c "$2"', "sh", c.id, String(TEXT_MAX)])
  return pane(textBox(text), "", [c.about])
}
