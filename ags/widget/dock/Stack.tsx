import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import Pango from "gi://Pango"
import { Gdk, Gtk } from "ags/gtk4"
import { bloomRow } from "../common/bloom"
import { attachFileDrag } from "../common/fileDrag"
import { menuSep } from "../common/contextMenu"
import { openPath } from "../files/fileList.ts"
import { fitSize } from "../launcher/filesModel"
import type { Stack } from "./configModel.ts"
import { countText, pick, type StackFile } from "./stackModel.ts"

// What a folder stack shows when it is clicked: its files as a grid or a list, in the dock menu's card
// card (Menu.tsx owns the popover). The folder is read when it opens and watched only while it is open.

const COLUMNS = 4
const FACE = { grid: 48, list: 20 } // px of a file's picture
const FILES_H = 292 // px: three rows of the grid and the top of a fourth, so it is plain that there is more
const LIST_W = 320 // file names need more room than menu rows
const SETTLE = 200 // ms: a burst of changes in the folder is one re-read
const BATCH = 200
const CAP = 5000 // files read at most, so a huge folder can't hold the dock up
const JOBS = 3 // pictures decoded at once: a photo takes a lot of memory until it is shrunk
const KEPT = 96 // pictures remembered, so a stack opened again has them at once
const PRIO = GLib.PRIORITY_DEFAULT
const LIST_ATTRS = "standard::name,standard::display-name,standard::type,standard::is-hidden,standard::fast-content-type,time::modified,time::modified-usec"

type File = StackFile & { path: string; type: string; icon: Gio.Icon }
type Listing = { files: File[]; total: number } | null // null: no such folder

export type StackHost = {
  scale: () => number
  /** how tall the files may get before they scroll */
  room: () => number
  fill: (children: Gtk.Widget[], keep: boolean) => void
  /** close, then act */
  choose: (act: () => void) => void
  close: () => void
  follow: () => void
  /** a file is being dragged out of the stack (it closed, the dock stays) */
  onDrag: (on: boolean) => void
}

const fail = (e: unknown) => {
  if (!(e instanceof GLib.Error && e.matches(Gio.io_error_quark(), Gio.IOErrorEnum.CANCELLED))) console.error("dock: stack", e)
}

function fileOf(dir: Gio.File, i: Gio.FileInfo): File {
  const isDir = i.get_file_type() === Gio.FileType.DIRECTORY
  const type = isDir ? "inode/directory" : (i.get_attribute_string("standard::fast-content-type") ?? "application/octet-stream")
  return {
    name: i.get_display_name(),
    path: dir.get_child(i.get_name()).get_path()!,
    modified: i.get_attribute_uint64("time::modified") + i.get_attribute_uint32("time::modified-usec") / 1e6,
    type,
    icon: Gio.content_type_get_icon(type),
  }
}

function read(path: string, sort: Stack["sort"], cancel: Gio.Cancellable): Promise<Listing> {
  const dir = Gio.File.new_for_path(path)
  return new Promise((resolve, reject) =>
    dir.enumerate_children_async(LIST_ATTRS, Gio.FileQueryInfoFlags.NONE, PRIO, cancel, (_s, res) => {
      let en: Gio.FileEnumerator
      try {
        en = dir.enumerate_children_finish(res)
      } catch (e) {
        const gone = e instanceof GLib.Error && [Gio.IOErrorEnum.NOT_FOUND, Gio.IOErrorEnum.NOT_DIRECTORY].some((c) => e.matches(Gio.io_error_quark(), c))
        return gone ? resolve(null) : reject(e)
      }
      const all: File[] = []
      const end = (f: () => void) => (en.close_async(PRIO, null, null), f())
      const next = () =>
        en.next_files_async(BATCH, PRIO, cancel, (_e, r) => {
          try {
            const got = en.next_files_finish(r)
            for (const i of got) if (!i.get_is_hidden()) all.push(fileOf(dir, i))
            if (got.length && all.length < CAP) next()
            else end(() => resolve({ files: pick(all, sort), total: all.length }))
          } catch (e) {
            end(() => reject(e))
          }
        })
      next()
    }),
  )
}

// ---------- pictures ----------

const taken = new Map<string, Gdk.Texture>()

/** the thumbnail other apps made for a file, or null */
const thumbnailOf = (path: string, cancel: Gio.Cancellable) =>
  new Promise<string | null>((resolve, reject) => {
    const f = Gio.File.new_for_path(path)
    f.query_info_async("thumbnail::path", Gio.FileQueryInfoFlags.NONE, PRIO, cancel, (_s, r) => {
      try {
        resolve(f.query_info_finish(r).get_attribute_byte_string("thumbnail::path"))
      } catch (e) {
        reject(e)
      }
    })
  })

const sizeOf = (path: string, cancel: Gio.Cancellable) =>
  new Promise<[number, number] | null>((resolve, reject) =>
    GdkPixbuf.Pixbuf.get_file_info_async(path, cancel, (_s, r) => {
      try {
        const [format, w, h] = GdkPixbuf.Pixbuf.get_file_info_finish(r)
        resolve(format && w && h ? [w, h] : null)
      } catch (e) {
        reject(e)
      }
    }),
  )

/** an image file shrunk to fit `px` (device px), off the main thread and the right way up */
async function shrink(path: string, px: number, cancel: Gio.Cancellable): Promise<Gdk.Texture | null> {
  const size = await sizeOf(path, cancel)
  if (!size) return null
  const [w, h] = fitSize(...size, px, px)
  return new Promise((resolve, reject) =>
    Gio.File.new_for_path(path).read_async(PRIO, cancel, (f, r) => {
      try {
        const stream = f!.read_finish(r)
        GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, w, h, true, cancel, (_s, r2) => {
          try {
            const pb = GdkPixbuf.Pixbuf.new_from_stream_finish(r2)
            resolve(Gdk.Texture.new_for_pixbuf(pb.apply_embedded_orientation() ?? pb))
          } catch (e) {
            reject(e)
          } finally {
            stream.close_async(PRIO, null, null)
          }
        })
      } catch (e) {
        reject(e)
      }
    }),
  )
}

async function picture(f: File, px: number, cancel: Gio.Cancellable): Promise<Gdk.Texture | null> {
  const key = `${f.path}\n${f.modified}\n${px}`
  const old = taken.get(key)
  if (old) return old
  const from = (await thumbnailOf(f.path, cancel)) ?? (f.type.startsWith("image/") ? f.path : null)
  const t = from ? await shrink(from, px, cancel) : null
  if (!t) return null
  taken.set(key, t)
  if (taken.size > KEPT) taken.delete(taken.keys().next().value!)
  return t
}

// ---------- the page ----------

function face(f: File, size: number) {
  // sized by its box, so a picture arriving later moves nothing
  const box = new Gtk.CenterBox({ widthRequest: size, heightRequest: size, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
  box.set_center_widget(new Gtk.Image({ gicon: f.icon, pixelSize: size }))
  const show = (t: Gdk.Texture, scale: number) => {
    const frame = new Gtk.Overlay({ overflow: Gtk.Overflow.HIDDEN, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
    frame.set_child(new Gtk.Box({ widthRequest: Math.round(t.get_width() / scale), heightRequest: Math.round(t.get_height() / scale) }))
    frame.add_overlay(new Gtk.Picture({ paintable: t, contentFit: Gtk.ContentFit.FILL, canShrink: true }))
    frame.add_css_class("dock-stack-picture")
    box.set_center_widget(frame)
  }
  return { box, show }
}

function cell(f: File, lead: Gtk.Widget, onClick: () => void) {
  const name = new Gtk.Label({ label: f.name, widthChars: 1, maxWidthChars: 1, hexpand: true, ellipsize: Pango.EllipsizeMode.MIDDLE })
  name.add_css_class("bloom-row-text")
  const body = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 })
  body.append(lead)
  body.append(name)
  const b = new Gtk.Button({ child: body })
  b.add_css_class("bloom-row") // the menu's one selection (menuSelection.ts) covers it
  b.add_css_class("dock-stack-cell")
  b.connect("clicked", onClick)
  return b
}

/** a name as long as a file's must not widen the card, and its ending matters */
function squeeze(w: Gtk.Widget) {
  if (w instanceof Gtk.Label && w.has_css_class("bloom-row-text")) {
    w.set_ellipsize(Pango.EllipsizeMode.MIDDLE)
    w.set_width_chars(1)
    w.set_max_width_chars(1)
    w.set_hexpand(true)
  }
  for (let c = w.get_first_child(); c; c = c.get_next_sibling()) squeeze(c)
}

const note = (text: string) => {
  const l = new Gtk.Label({ label: text })
  l.add_css_class("dock-stack-note")
  return l
}

export class StackPage {
  private cancel = new Gio.Cancellable()
  private monitor: Gio.FileMonitor | null = null
  private timer = 0
  private drawn = "" // what is on show, to leave it alone when nothing changed
  private filled = false
  private path: string
  private stack: Stack
  private host: StackHost

  constructor(path: string, stack: Stack, host: StackHost) {
    this.path = path
    this.stack = stack
    this.host = host
  }

  /** read the folder and draw it; from then on it follows the folder until `dispose` */
  async load() {
    this.watch() // first, so nothing that changes during the read is missed
    await this.draw()
  }

  /** something to show when the folder is slow to answer */
  wait() {
    if (!this.filled) this.fill([this.head(), note("Loading…")], false)
  }

  private fill(children: Gtk.Widget[], keep: boolean) {
    this.filled = true
    this.host.fill(children, keep)
  }

  dispose() {
    this.cancel.cancel()
    this.monitor?.cancel()
    this.monitor = null
    if (this.timer) GLib.source_remove(this.timer)
    this.timer = 0
  }

  private watch() {
    try {
      this.monitor = Gio.File.new_for_path(this.path).monitor_directory(Gio.FileMonitorFlags.WATCH_MOVES, null)
    } catch (e) {
      return fail(e) // it still opens, it just doesn't follow
    }
    this.monitor.connect("changed", () => {
      if (this.timer || this.cancel.is_cancelled()) return
      this.timer = GLib.timeout_add(PRIO, SETTLE, () => {
        this.timer = 0
        this.draw().catch(fail)
        return GLib.SOURCE_REMOVE
      })
    })
  }

  private head(sub?: string) {
    // one line, not the menus' tall header: the room goes to the files
    const name = new Gtk.Label({ label: GLib.path_get_basename(this.path), xalign: 0, hexpand: true, widthChars: 1, maxWidthChars: 1, ellipsize: Pango.EllipsizeMode.MIDDLE })
    name.add_css_class("dock-stack-title")
    const box = new Gtk.Box({ spacing: 12 })
    box.add_css_class("dock-stack-head")
    box.append(name)
    if (sub) {
      const count = new Gtk.Label({ label: sub })
      count.add_css_class("bloom-muted")
      box.append(count)
    }
    return box
  }

  private async draw() {
    let got: Listing
    try {
      got = await read(this.path, this.stack.sort, this.cancel)
    } catch (e) {
      if (this.cancel.is_cancelled()) return
      fail(e)
      if (!this.drawn) this.fill([this.head(), note("Can't read this folder")], false)
      return
    }
    if (this.cancel.is_cancelled()) return
    // a download grows many times a second: draw again only when the files themselves are others
    const sig = got ? JSON.stringify([got.total, got.files.map((f) => f.path)]) : "gone"
    if (sig === this.drawn) return
    const again = this.drawn !== ""
    this.drawn = sig
    if (!got) return this.fill([this.head(), note("Folder not found")], again)

    const { files, total } = got
    const open = bloomRow({ text: "Open in Files", onClick: () => this.host.choose(() => openPath(this.path)) })
    const body = files.length ? this.files(files) : note("Empty")
    this.fill([this.head(files.length ? countText(files.length, total) : undefined), body, menuSep(), open], again)
  }

  private files(files: File[]): Gtk.Widget {
    const grid = this.stack.view !== "list" // the fan is still to come: it shows as a grid
    const size = grid ? FACE.grid : FACE.list
    const scale = this.host.scale()
    const faces = files.map((f) => face(f, size))
    const rows = files.map((f, i) => {
      const act = () => this.host.choose(() => openPath(f.path))
      const row = grid ? cell(f, faces[i].box, act) : bloomRow({ text: f.name, lead: faces[i].box, onClick: act })
      if (!grid) squeeze(row)
      row.set_tooltip_text(f.name)
      attachFileDrag(row, f.path, {
        begin: () => {
          this.host.onDrag(true)
          this.host.close()
        },
        end: () => this.host.onDrag(false),
      })
      return row
    })

    let list: Gtk.Widget
    if (grid) {
      const g = new Gtk.Grid({ columnHomogeneous: true })
      rows.forEach((r, i) => g.attach(r, i % COLUMNS, Math.floor(i / COLUMNS), 1, 1))
      // a folder with two files still has the width of a row
      for (let i = rows.length; i < COLUMNS; i++) g.attach(new Gtk.Box(), i, 0, 1, 1)
      list = g
    } else {
      const b = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, widthRequest: LIST_W })
      b.add_css_class("dock-stack-list")
      rows.forEach((r) => b.append(r))
      list = b
    }
    const scroll = new Gtk.ScrolledWindow({
      child: list,
      hscrollbarPolicy: Gtk.PolicyType.NEVER,
      // a scrollbar, even unseen, asks for more height than a row or two has
      vscrollbarPolicy: files.length > COLUMNS ? Gtk.PolicyType.AUTOMATIC : Gtk.PolicyType.NEVER,
      propagateNaturalHeight: true,
      propagateNaturalWidth: true,
      maxContentHeight: Math.min(FILES_H, this.host.room()),
    })
    scroll.vadjustment.connect("value-changed", () => this.host.follow())

    this.pictures(files, (i, t) => faces[i].show(t, scale), Math.round(size * scale))
    return scroll
  }

  private pictures(files: File[], show: (i: number, t: Gdk.Texture) => void, px: number) {
    let at = 0
    const work = async () => {
      while (at < files.length && !this.cancel.is_cancelled()) {
        const i = at++
        try {
          const t = await picture(files[i], px, this.cancel)
          if (t && !this.cancel.is_cancelled()) show(i, t)
        } catch {
          // cancelled, or not a picture after all: the file keeps its type icon
        }
      }
    }
    for (let n = 0; n < JOBS; n++) work()
  }
}
