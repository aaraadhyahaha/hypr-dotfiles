import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import Gio from "gi://Gio"
import GLib from "gi://GLib"
import cairo from "cairo"
import { focusMode } from "../../../service/focusMode"
import { watchBackdrop, type Prepared } from "../glass/backdrop"
import { backdropChanged, setWallSource } from "../glass/glass"
import { MENUBAR } from "./config"
import { columnMeans, GLW_HEADER, gridLuminance, luminance, parseGlwHeader, SAFE_ALPHA, shadeAlpha, type LumGrid } from "./shadeModel"

// The dark shade between the wallpaper and the menu bar's white ink (bar.menubar). A window of its own,
// under the windows, so it reaches past the bar without taking room or clicks.

/** The alpha for what lies behind the bar: the wallpaper's top rows, in the physical px of the file. */
function measure(p: Prepared | null, monitor: Gdk.Monitor): number {
  if (!p) return SAFE_ALPHA
  try {
    const file = Gio.File.new_for_path(p.path).read(null)
    try {
      const head = parseGlwHeader(file.read_bytes(GLW_HEADER, null).toArray())
      if (!head) throw new Error("not a GLW1 file")
      const scale = head.width / monitor.get_geometry().width
      const rows = Math.min(head.height, Math.round(MENUBAR.height * scale))
      const px = file.read_bytes(head.width * rows * 4, null).toArray()
      return shadeAlpha(columnMeans(px, head.width, rows))
    } finally {
      file.close(null)
    }
  } catch (e) {
    console.error(`menubar: reading the wallpaper failed: ${e}`)
    return SAFE_ALPHA
  }
}

// The whole wallpaper's brightness, coarsely: one pixel row for each row of cells. Glass panels start from it.
const COLS = 32, ROWS = 18
function readGrid(p: Prepared): LumGrid | null {
  try {
    const file = Gio.File.new_for_path(p.path).read(null)
    try {
      const head = parseGlwHeader(file.read_bytes(GLW_HEADER, null).toArray())
      if (!head) return null
      const cells: number[] = []
      for (let i = 0; i < ROWS; i++) {
        const y = Math.floor(((i + 0.5) * head.height) / ROWS)
        file.seek(GLW_HEADER + y * head.width * 4, GLib.SeekType.SET, null)
        cells.push(...columnMeans(file.read_bytes(head.width * 4, null).toArray(), head.width, 1, COLS).map(luminance))
      }
      return { cols: COLS, rows: ROWS, cells }
    } finally {
      file.close(null)
    }
  } catch (e) {
    console.error(`menubar: reading the wallpaper failed: ${e}`)
    return null
  }
}

let grid: LumGrid | null = null
let size = { width: 1, height: 1 }

// a file monitor nobody holds is collected, and new wallpapers go unseen
const watches: ReturnType<typeof watchBackdrop>[] = []

/** Returns the shade's alpha now. */
export function createShade(monitor: Gdk.Monitor): () => number {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor
  // the gradient is drawn at full strength in _menubar.scss: the box's opacity is the alpha
  const box = new Gtk.Box({ cssClasses: ["shade"], opacity: SAFE_ALPHA })
  const win = new Astal.Window({
    application: app,
    name: "menubar-shade",
    namespace: "menubar-shade",
    cssClasses: ["MenuBarShade"],
    gdkmonitor: monitor,
    layer: Astal.Layer.BOTTOM,
    exclusivity: Astal.Exclusivity.IGNORE,
    anchor: TOP | LEFT | RIGHT,
    canTarget: false,
    child: box,
  })

  let alpha = SAFE_ALPHA
  let wall: Prepared | null = null
  const update = () => {
    alpha = measure(wall, monitor)
    box.opacity = alpha
  }

  // clicks go through. GTK sends the region with the next frame only, and loses it on a resize
  const passClicks = () => {
    win.get_surface()?.set_input_region(new cairo.Region())
    box.queue_draw()
  }
  win.connect("realize", () => {
    let last = ""
    win.get_surface()?.connect("layout", (_s, w: number, h: number) => {
      if (last === `${w}x${h}`) return
      const first = last === ""
      last = `${w}x${h}`
      passClicks()
      if (!first) update() // another scale: the bar covers other rows of the wallpaper
    })
  })
  win.connect("map", passClicks)

  win.visible = !focusMode.get()
  focusMode.subscribe(() => (win.visible = !focusMode.get()))

  // here, not on import: the glass-pill bar imports this file too and measures for itself
  setWallSource((r) => (grid ? gridLuminance(grid, r, size.width, size.height) : -1))
  const output = monitor.get_connector()
  if (output)
    watches.push(
      watchBackdrop(output, (p) => {
        wall = p
        update()
        grid = p && readGrid(p)
        size = monitor.get_geometry()
        backdropChanged()
      }),
    )
  return () => alpha
}
