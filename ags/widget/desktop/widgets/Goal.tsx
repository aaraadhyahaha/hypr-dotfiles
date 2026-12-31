import { Gdk, Gtk } from "ags/gtk4"
import { onCleanup } from "ags"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import Pango from "gi://Pango"
import { sizePx } from "../layout"
import { getGrid } from "../store"
import { EmptyState, box, head, label } from "./common"
import { editorPopover, field } from "./editor"
import type { Config, WidgetProps } from "./types"

// Vision: a picture of where you're headed, with a title and caption over a dark fade.

const str = (v: unknown) => (typeof v === "string" ? v : "")

// decode at the size it's shown (cover), off the main loop, so a 24MP photo never stalls the desktop
function loadCover(path: string, w: number, h: number, done: (t: Gdk.Texture | null) => void) {
  try {
    const [, iw, ih] = GdkPixbuf.Pixbuf.get_file_info(path)
    if (!iw || !ih) return done(null)
    const scale = Math.min(1, Math.max(w / iw, h / ih))
    const stream = Gio.File.new_for_path(path).read(null)
    GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(
      stream,
      Math.round(iw * scale),
      Math.round(ih * scale),
      true,
      null,
      (_src, res) => {
        try {
          const pb = GdkPixbuf.Pixbuf.new_from_stream_finish(res)
          done(Gdk.Texture.new_for_pixbuf(pb))
        } catch (e) {
          console.error("goal: can't decode", path, e)
          done(null)
        } finally {
          stream.close(null)
        }
      },
    )
  } catch (e) {
    console.error("goal: can't open", path, e)
    done(null)
  }
}

export default function Goal(p: WidgetProps) {
  const pic = new Gtk.Picture({ contentFit: Gtk.ContentFit.COVER, hexpand: true, vexpand: true })
  pic.add_css_class("dw-goal-pic")
  const hint = p.preview || p.size === "s" ? "" : "Right-click → Edit Widget…"
  // without a picture it is a card like the rest: its name in the head, and its caption as a note where there is room
  const top = head("")
  const roomy = p.size === "l" || p.size === "xl"
  const note = label("", "mb-note", { wrap: true, lines: 2, ellipsize: Pango.EllipsizeMode.END, maxWidthChars: 18 })
  const empty = box("dw-goal-empty", true, 0, [...top.parts, EmptyState("", "Add a picture", hint), note], { hexpand: true, vexpand: true })

  const title = label("", "dw-goal-title", { wrap: true, lines: 2, ellipsize: Pango.EllipsizeMode.END })
  const caption = label("", "dw-goal-caption", { wrap: true, lines: 2, ellipsize: Pango.EllipsizeMode.END })
  const scrim = box("dw-goal-scrim", true, 2, [title, caption], { valign: Gtk.Align.END, hexpand: true })

  // vhomogeneous off: the hidden page must not make the card taller than its slot
  const stack = new Gtk.Stack({ transitionType: Gtk.StackTransitionType.CROSSFADE, transitionDuration: 300, hexpand: true, vexpand: true, vhomogeneous: false })
  // first, so shown until sync() decides: a picture still decoding is not a missing one
  stack.add_named(new Gtk.Box(), "loading")
  stack.add_named(empty, "empty")
  stack.add_named(pic, "pic")

  const { w, h } = sizePx(p.size, getGrid())
  let shown: string | null = null // null: "" is no picture, and has to be shown as that
  let missing = false
  // the fade and the text on it belong to a picture
  const show = (name: "empty" | "pic") => {
    stack.set_visible_child_name(name)
    missing = name === "empty"
    scrim.visible = !missing && (title.visible || caption.visible)
  }
  const sync = () => {
    const c = p.config.get()
    title.label = str(c.title)
    caption.label = str(c.caption)
    top.title.label = title.label || "Goal"
    note.label = caption.label
    note.visible = roomy && !!caption.label
    title.visible = !!title.label
    caption.visible = !!caption.label
    scrim.visible = !missing && (title.visible || caption.visible)
    const path = str(c.image)
    if (path === shown) return
    shown = path
    if (!path || !GLib.file_test(path, GLib.FileTest.EXISTS)) {
      show("empty")
      return
    }
    // 2x for the 1.25 fractional scale (GTK renders at the next integer scale)
    loadCover(path, w * 2, h * 2, (t) => {
      if (shown !== path) return
      pic.set_paintable(t)
      show(t ? "pic" : "empty")
    })
  }
  onCleanup(p.config.subscribe(sync))
  sync()

  const o = new Gtk.Overlay({ child: stack, hexpand: true, vexpand: true })
  o.add_overlay(scrim)
  const edge = box("dw-goal-edge")
  edge.set_can_target(false)
  o.add_overlay(edge)
  return o
}

export function editGoal(anchor: Gtk.Widget, config: Config, set: (c: Config) => void) {
  const pick = new Gtk.Button({ label: config.image ? "Change Picture…" : "Choose Picture…", hexpand: true })
  pick.add_css_class("dw-button")
  const clear = new Gtk.Button({ label: "Remove", visible: !!config.image })
  clear.add_css_class("dw-button")
  clear.connect("clicked", () => {
    set({ image: "" })
    clear.visible = false
    pick.label = "Choose Picture…"
  })
  pick.connect("clicked", () => {
    const filter = new Gtk.FileFilter({ name: "Images" })
    filter.add_mime_type("image/*")
    const filters = new Gio.ListStore({ itemType: Gtk.FileFilter.$gtype })
    filters.append(filter)
    const dialog = new Gtk.FileDialog({
      title: "Choose a Picture",
      filters,
      initialFolder: Gio.File.new_for_path(`${GLib.get_home_dir()}/Pictures`),
    })
    dialog.open(null, null, (_d, res) => {
      try {
        const f = dialog.open_finish(res)
        const path = f?.get_path()
        if (!path) return
        set({ image: path })
        clear.visible = true
        pick.label = "Change Picture…"
      } catch {
        // dismissed
      }
    })
  })
  return editorPopover(anchor, "Goal", [
    field("Title", str(config.title), (v) => set({ title: v }), "What you're working towards"),
    field("Caption", str(config.caption), (v) => set({ caption: v }), "Why it matters"),
    box("dw-field-row", false, 8, [pick, clear]),
  ])
}
