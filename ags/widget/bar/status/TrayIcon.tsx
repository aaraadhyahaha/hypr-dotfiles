import { onCleanup } from "ags"
import { Gdk, Gtk } from "ags/gtk4"
import type AstalTray from "gi://AstalTray?version=0.1"
import GdkPixbuf from "gi://GdkPixbuf"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import Graphene from "gi://Graphene"
import Gsk from "gi://Gsk"
import { appName, paneAppIcon } from "../../common/appIcon"
import { glyphMask, inkBox } from "./trayGlyphModel"
import { MARK_BOX, trayMark } from "./trayMarks"

// A tray app on the menu bar, in the bar's white ink like every other icon (bar.tray): our own drawing of the app
// (trayMarks.ts), else the app's own symbolic icon where it has one, else the drawing taken out of its Pane tile or its image (trayGlyphModel.ts).

const SIZE = 17 // the bar's icons
const WIDE = 22 // a drawing much wider than tall would look small at that width
const WORK = 128 // px the drawing is found at, before it is scaled once to the screen's px

type Image = { px: Uint8Array; n: number }

/** any icon as WORK by WORK RGBA rows */
function load(icon: Gio.Icon | GdkPixbuf.Pixbuf): Image | null {
  let src: GdkPixbuf.Pixbuf | null
  if (icon instanceof GdkPixbuf.Pixbuf) src = icon
  else {
    const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
    const path = theme.lookup_by_gicon(icon, WORK, 1, Gtk.TextDirection.NONE, 0).get_file()?.get_path()
    src = path ? GdkPixbuf.Pixbuf.new_from_file_at_size(path, WORK, WORK) : null
  }
  if (!src) return null
  const k = Math.min(WORK / src.get_width(), WORK / src.get_height())
  const w = Math.max(1, Math.round(src.get_width() * k)), h = Math.max(1, Math.round(src.get_height() * k))
  const out = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, WORK, WORK)!
  out.fill(0)
  const x = (WORK - w) >> 1, y = (WORK - h) >> 1
  src.composite(out, x, y, w, h, x, y, k, k, GdkPixbuf.InterpType.BILINEAR, 255)
  return { px: out.get_pixels(), n: WORK }
}

/** the image as white ink on a square `side` logical px wide, its drawing as large as fits */
function draw({ px, n }: Image, scale: number): { texture: Gdk.Texture; side: number } | null {
  const mask = glyphMask(px, n)
  // no drawing to take out: the icon itself, without its colours
  const shown = mask ?? Uint8Array.from({ length: n * n }, (_, i) => px[i * 4 + 3])
  const box = inkBox(shown, n)
  if (!box) return null
  const side = box.w > box.h * 1.6 ? WIDE : SIZE
  const size = Math.round(side * scale)
  const white = new Uint8Array(n * n * 4)
  for (let i = 0; i < n * n; i++) {
    const grey = mask ? 255 : Math.round(0.3 * px[i * 4] + 0.59 * px[i * 4 + 1] + 0.11 * px[i * 4 + 2])
    white.set([grey, grey, grey, shown[i]], i * 4)
  }
  const src = GdkPixbuf.Pixbuf.new_from_bytes(new GLib.Bytes(white), GdkPixbuf.Colorspace.RGB, true, 8, n, n, n * 4)
  const cut = src.new_subpixbuf(box.x, box.y, box.w, box.h)
  const k = size / Math.max(box.w, box.h)
  const w = Math.max(1, Math.round(box.w * k)), h = Math.max(1, Math.round(box.h * k))
  const small = cut.scale_simple(w, h, GdkPixbuf.InterpType.HYPER)
  if (!small) return null
  const out = GdkPixbuf.Pixbuf.new(GdkPixbuf.Colorspace.RGB, true, 8, size, size)!
  out.fill(mask ? 0xffffff00 : 0)
  small.copy_area(0, 0, w, h, out, (size - w) >> 1, (size - h) >> 1)
  return { texture: Gdk.Texture.new_for_pixbuf(out), side }
}

/** our own drawing of the app, kept as a vector so it is sharp at any scale */
function drawn(item: AstalTray.TrayItem): Gdk.Paintable | null {
  const mark = trayMark(appName(item.id, item.title, item.tooltipMarkup), item.title, item.tooltipMarkup)
  const path = mark && Gsk.Path.parse(mark)
  if (!path) return null
  const white = new Gdk.RGBA()
  white.parse("white")
  const s = new Gtk.Snapshot()
  s.append_fill(path, Gsk.FillRule.EVEN_ODD, white)
  return s.to_paintable(new Graphene.Size({ width: MARK_BOX, height: MARK_BOX }))
}

/** the theme's one-colour version of an icon named by the app */
function symbolic(icon: unknown): Gio.Icon | null {
  if (!(icon instanceof Gio.ThemedIcon)) return null
  const theme = Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
  const name = icon.get_names().map((n) => (n.endsWith("-symbolic") ? n : `${n}-symbolic`)).find((n) => theme.has_icon(n))
  return name ? new Gio.ThemedIcon({ name }) : null
}

export default function TrayIcon({ item }: { item: AstalTray.TrayItem }) {
  return (
    <image
      pixelSize={SIZE}
      $={(self: Gtk.Image) => {
        const sync = () => {
          self.pixelSize = SIZE
          const own = drawn(item)
          if (own) return self.set_from_paintable(own)
          const icon = item.gicon as Gio.Icon | GdkPixbuf.Pixbuf | null
          const sign = symbolic(icon)
          if (sign) return self.set_from_gicon(sign)
          const scale = self.get_native()?.get_surface()?.get_scale() ?? self.get_scale_factor()
          // Electron apps have a generic id, but name themselves in the title or tooltip
          for (const from of [paneAppIcon(item.id, item.title, item.tooltipMarkup), icon]) {
            try {
              const image = from && load(from)
              const glyph = image && draw(image, scale)
              if (!glyph) continue
              self.pixelSize = glyph.side
              return self.set_from_paintable(glyph.texture)
            } catch (e) {
              console.error(`menubar: drawing the tray icon of ${item.id} failed: ${e}`)
            }
          }
          if (icon) self.set_from_gicon(icon as Gio.Icon)
        }
        const id = item.connect("notify::gicon", sync)
        self.connect("realize", sync)
        onCleanup(() => item.disconnect(id))
        sync()
      }}
    />
  )
}
