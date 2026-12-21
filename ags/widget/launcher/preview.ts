import { Gtk, Gdk } from "ags/gtk4"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GObject from "gi://GObject"
import GdkPixbuf from "gi://GdkPixbuf"
import Pango from "gi://Pango"
import { execAsync } from "ags/process"
import {
  type Recent,
  previewKind,
  looksBinary,
  firstLines,
  formatSize,
  itemCount,
  tildePath,
  kindOf,
  whenText,
  isPdf,
  isScript,
} from "./filesModel"

// Gtk.RecentManager's list, file icons, and the preview pane beside files and clipboard entries.
// Everything that touches the disk is async and takes a Gio.Cancellable, so arrowing
// through results never stalls the launcher.

const HOME = GLib.get_home_dir()
// the pane's content box, px: the panel's 540 less the 280 list, the hairline and 2 × 12 padding.
// Labels get width/maxWidthChars 1 so their natural width is ~0 and the pane never grows past it
const PREVIEW_W = 235
const PREVIEW_H = 336 - 2 * 12
const VISUAL_H = 240 // at most: it gives way to a name on two lines
const TEXT_CHUNK = 16 * 1024
const TEXT_LINES = 40
const DIR_CAP = 500
const PRIO = GLib.PRIORITY_DEFAULT

const INFO_ATTRS = [
  "standard::content-type",
  "standard::type",
  "standard::size",
  "time::modified",
].join(",")

// newest first, local files that still exist
export function listRecent(max: number): Recent[] {
  const out: Recent[] = []
  const items = Gtk.RecentManager.get_default()
    .get_items()
    .filter((i) => i.is_local())
    .sort((a, b) => b.get_modified().to_unix() - a.get_modified().to_unix())
  for (const i of items) {
    if (out.length >= max) break
    const path = Gio.File.new_for_uri(i.get_uri()).get_path()
    if (path && i.exists()) out.push({ path, modified: i.get_modified().to_unix() * 1000 })
  }
  return out
}

// opening from the launcher counts as using the file
export function addRecent(path: string) {
  if (GLib.file_test(path, GLib.FileTest.IS_REGULAR))
    Gtk.RecentManager.get_default().add_item(Gio.File.new_for_path(path).get_uri())
}

// by name only: one stat for folders (none with `dir` given), no file reads. One icon per ending is
// kept: a list of files asks for the same few on every keystroke
const icons = new Map<string, Gio.Icon>()
export function fileIcon(path: string, dir = GLib.file_test(path, GLib.FileTest.IS_DIR)): Gio.Icon {
  const name = path.slice(path.lastIndexOf("/") + 1)
  const dot = name.lastIndexOf(".")
  const kind = dir ? "/" : dot > 0 ? name.slice(dot).toLowerCase() : name
  let icon = icons.get(kind)
  if (!icon) {
    icon = Gio.content_type_get_icon(dir ? "inode/directory" : isScript(name) ? "text/javascript" : Gio.content_type_guess(path, null)[0])
    if (icons.size < 500) icons.set(kind, icon)
  }
  return icon
}

const queryInfo = (f: Gio.File, cancel: Gio.Cancellable) =>
  new Promise<Gio.FileInfo>((ok, fail) =>
    f.query_info_async(INFO_ATTRS, Gio.FileQueryInfoFlags.NONE, PRIO, cancel, (_s, res) => {
      try { ok(f.query_info_finish(res)) } catch (e) { fail(e) }
    }))

const readHead = (f: Gio.File, cancel: Gio.Cancellable) =>
  new Promise<Uint8Array>((ok, fail) =>
    f.read_async(PRIO, cancel, (_s, res) => {
      let stream: Gio.FileInputStream
      try { stream = f.read_finish(res) } catch (e) { return fail(e) }
      stream.read_bytes_async(TEXT_CHUNK, PRIO, cancel, (_s2, res2) => {
        try { ok(stream.read_bytes_finish(res2).get_data() ?? new Uint8Array()) } catch (e) { fail(e) }
        finally { stream.close_async(PRIO, null, null) }
      })
    }))

// decoded off the main loop at the size it's shown, at the device scale. It covers the visual area;
// a smaller picture keeps its own size
export const loadImage = (path: string, scale: number, cancel: Gio.Cancellable) =>
  new Promise<{ tex: Gdk.Texture; small: boolean; iw: number; ih: number }>((ok, fail) => {
    const [, iw, ih] = GdkPixbuf.Pixbuf.get_file_info(path)
    if (!iw || !ih) return fail(new Error("not an image"))
    const s = Math.min(1, Math.max((PREVIEW_W * scale) / iw, (VISUAL_H * scale) / ih))
    let stream: Gio.FileInputStream
    try { stream = Gio.File.new_for_path(path).read(cancel) } catch (e) { return fail(e) }
    GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, Math.ceil(iw * s), Math.ceil(ih * s), true, cancel, (_s, res) => {
      try {
        const tex = Gdk.Texture.new_for_pixbuf(GdkPixbuf.Pixbuf.new_from_stream_finish(res)!)
        ok({ tex, small: iw < PREVIEW_W && ih < VISUAL_H, iw, ih })
      } catch (e) { fail(e) }
      finally { stream.close(null) }
    })
  })

const label = (text: string, cls: string, props: Partial<Gtk.Label.ConstructorProps> = {}) => {
  const l = new Gtk.Label({ label: text, xalign: 0, ...props })
  l.add_css_class(cls)
  return l
}

// the well the picture, text or icon sits in: it takes the height the text below leaves
const visualBox = (cls: string) =>
  new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, vexpand: true, overflow: Gtk.Overflow.HIDDEN, cssClasses: ["lnch-view", cls] })

const iconVisual = (gicon: Gio.Icon) => {
  const v = visualBox("icon-view")
  v.append(new Gtk.Image({ gicon, pixelSize: 80, vexpand: true, valign: Gtk.Align.CENTER }))
  return v
}

export const imageVisual = (tex: Gdk.Texture, small: boolean) => {
  const v = visualBox("image-view")
  // asks for no size of its own, so a large picture can't push the pane wider
  const box = new Gtk.Overlay({ vexpand: true, hexpand: true })
  box.add_overlay(new Gtk.Picture({ paintable: tex, contentFit: small ? Gtk.ContentFit.SCALE_DOWN : Gtk.ContentFit.COVER }))
  v.append(box)
  return v
}

// `text` in the code font, cut off at the bottom of the well; long lines wrap
export const textBox = (text: string) => {
  const v = visualBox("text-view")
  if (!text) {
    v.append(label("Empty file", "hint", { xalign: 0.5, vexpand: true }))
    return v
  }
  const sw = new Gtk.ScrolledWindow({
    hscrollbarPolicy: Gtk.PolicyType.NEVER, vscrollbarPolicy: Gtk.PolicyType.EXTERNAL, vexpand: true, canTarget: false,
  })
  sw.set_child(label(text, "code", {
    yalign: 0, widthChars: 1, maxWidthChars: 1, hexpand: true, wrap: true, wrapMode: Pango.WrapMode.WORD_CHAR,
  }))
  v.append(sw)
  return v
}

// the well, then the name and a line or two about it
export function pane(visual: Gtk.Widget, name: string, lines: string[], where = "") {
  const b = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, heightRequest: PREVIEW_H, widthRequest: PREVIEW_W })
  b.append(visual)
  const line = (text: string, cls: string, props = {}) =>
    b.append(label(text, cls, { widthChars: 1, maxWidthChars: 1, ellipsize: Pango.EllipsizeMode.END, ...props }))
  if (name) line(name, "name", { wrap: true, wrapMode: Pango.WrapMode.WORD_CHAR, lines: 2 })
  for (const l of lines) if (l) line(l, "meta")
  if (where) line(where, "meta", { ellipsize: Pango.EllipsizeMode.MIDDLE })
  return b
}

// a PDF's first page as a picture, kept in the cache by path and date
async function pdfPage(path: string, modified: number, scale: number): Promise<string> {
  const dir = `${GLib.get_user_cache_dir()}/ags-pdf`
  const key = GLib.compute_checksum_for_string(GLib.ChecksumType.MD5, `${path}:${modified}:${scale}`, -1)
  const out = `${dir}/${key}`
  if (!GLib.file_test(`${out}.png`, GLib.FileTest.EXISTS)) {
    GLib.mkdir_with_parents(dir, 0o700)
    await execAsync(["pdftoppm", "-png", "-singlefile", "-f", "1", "-l", "1", "-scale-to", String(Math.round(VISUAL_H * 0.8 * scale)), path, out])
  }
  return `${out}.png`
}

// the page on the well, whole, at the size it was drawn for
async function pdfVisual(path: string, modified: number, scale: number) {
  const tex = Gdk.Texture.new_from_filename(await pdfPage(path, modified, scale))
  const v = visualBox("pdf-view")
  const w = Math.min(tex.get_width() / scale, PREVIEW_W - 20)
  const pic = new FitPicture({
    paintable: tex, contentFit: Gtk.ContentFit.FILL, canShrink: true, vexpand: true, cssClasses: ["page"],
    widthRequest: Math.round(w), heightRequest: Math.round((w * tex.get_height()) / tex.get_width()),
    halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER,
  })
  v.append(pic)
  return v
}

// a Picture whose size is its size request: a plain one asks for the texture's pixel size,
// which for a HiDPI picture is more than the space it should take
const FitPicture = GObject.registerClass(
  { GTypeName: "AgsFitPicture" },
  class FitPicture extends Gtk.Picture {
    vfunc_measure(o: Gtk.Orientation, _for: number): [number, number, number, number] {
      const s = o === Gtk.Orientation.HORIZONTAL ? this.widthRequest : this.heightRequest
      return [s, s, -1, -1]
    }
  },
)

const dirCount = (f: Gio.File, cancel: Gio.Cancellable) =>
  new Promise<string>((ok, fail) =>
    f.enumerate_children_async("standard::is-hidden", Gio.FileQueryInfoFlags.NONE, PRIO, cancel, (_s, res) => {
      let en: Gio.FileEnumerator
      try { en = f.enumerate_children_finish(res) } catch (e) { return fail(e) }
      en.next_files_async(DIR_CAP + 1, PRIO, cancel, (_s2, res2) => {
        try {
          const n = en.next_files_finish(res2).filter((i) => !i.get_is_hidden()).length
          ok(itemCount(Math.min(n, DIR_CAP), n > DIR_CAP))
        } catch (e) { fail(e) }
        finally { en.close_async(PRIO, null, null) }
      })
    }))

// the pane for one path; rejects when cancelled or unreadable (the caller shows a fallback).
// `scale`: the window's scale
export async function loadPreview(path: string, scale: number, cancel: Gio.Cancellable): Promise<Gtk.Widget> {
  const f = Gio.File.new_for_path(path)
  const info = await queryInfo(f, cancel)
  const isDir = info.get_file_type() === Gio.FileType.DIRECTORY
  const ct = info.get_content_type() ?? "application/octet-stream"
  const modified = (info.get_modification_date_time()?.to_unix() ?? 0) * 1000
  const name = GLib.path_get_basename(path) || path
  const about = (size: string) =>
    [kindOf(name, isDir, Gio.content_type_get_description(ct)), size, modified && whenText(modified, Date.now())].filter(Boolean).join(" · ")
  const show = (v: Gtk.Widget, lines: string[]) => pane(v, name, lines, tildePath(GLib.path_get_dirname(path), HOME))

  if (isDir) return show(iconVisual(fileIcon(path, true)), [about(await dirCount(f, cancel))])
  const size = formatSize(info.get_size())
  const kind = isScript(name) ? "text" : previewKind(ct, false, Gio.content_type_is_a)
  try {
    if (kind === "image") {
      const img = await loadImage(path, scale, cancel)
      return show(imageVisual(img.tex, img.small), [about(size), `${img.iw} × ${img.ih}`])
    }
    if (isPdf(path)) return show(await pdfVisual(path, modified, scale), [about(size)])
    if (kind === "text") {
      const head = await readHead(f, cancel)
      if (!looksBinary(head)) {
        const text = firstLines(new TextDecoder("utf-8", { fatal: false }).decode(head), TEXT_LINES)
        return show(textBox(text), [about(size)])
      }
    }
  } catch (e) {
    if (cancel.is_cancelled()) throw e
    // unreadable as what it claims to be: its icon
  }
  return show(iconVisual(fileIcon(path, false)), [about(size)])
}

// the pane beside the list. The old content stays until the new one is ready, so arrowing never
// shows a blank pane
export class PreviewPane {
  readonly widget = new Gtk.Box({ visible: false, cssClasses: ["lnch-pane"] })
  private shown: string | null = null
  private cancel: Gio.Cancellable | null = null

  // `id` names what is shown; `load` is only called when it changed
  show(id: string, load: (cancel: Gio.Cancellable) => Promise<Gtk.Widget>) {
    if (id === this.shown) return
    this.stop()
    this.shown = id
    const cancel = (this.cancel = new Gio.Cancellable())
    load(cancel)
      .then((w) => { if (!cancel.is_cancelled()) this.swap(w) })
      .catch((e) => {
        if (cancel.is_cancelled()) return
        console.error("launcher preview:", id, e)
        this.swap(null)
      })
  }

  clear() {
    this.stop()
    this.swap(null)
  }

  private stop() {
    this.cancel?.cancel()
    this.cancel = null
    this.shown = null
  }

  private swap(w: Gtk.Widget | null) {
    const old = this.widget.get_first_child()
    if (old) this.widget.remove(old)
    if (w) this.widget.append(w)
  }
}
