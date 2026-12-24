import Gio from "gi://Gio"
import GioUnix from "gi://GioUnix"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { Gdk, Gtk } from "ags/gtk4"
import { appIcon, tileIcon } from "../common/appIcon"
import { thumbCrop } from "./minimizeModel.ts"

// icon → texture cache. Misses return null at once and load one per low-priority idle,
// so nothing is decoded on the startup path; `onTexture` fires when one arrives.

const FALLBACK = "application-x-executable"
const CACHE_MAX = 2048 // magnified icons are kept at every size between rest and full zoom
const cache = new Map<string, Gdk.Texture | null>()
const queue: { id: string; icon: Gio.Icon; px: number }[] = []
const queued = new Set<string>()
// sizes wanted later (warmIcon): loaded only when nothing is queued, and without telling anyone
const warm: { id: string; icon: Gio.Icon; px: number }[] = []
const warmed = new Set<string>()
const listeners = new Set<() => void>()
let idle = 0
let renderer: Gtk.Widget | null = null

const theme = () => Gtk.IconTheme.get_for_display(Gdk.Display.get_default()!)
const idOf = (icon: Gio.Icon, px: number) => `${icon.to_string()}@${px}`

/** the widget whose native renderer rasterises icons that have no file (resource icons) */
export function useRenderer(w: Gtk.Widget) {
  renderer = w
}

export function onTexture(f: () => void): () => void {
  listeners.add(f)
  return () => listeners.delete(f)
}

function fromPaintable(p: Gdk.Paintable, px: number): Gdk.Texture | null {
  const r = renderer?.get_native()?.get_renderer()
  if (!r) return null
  const s = new Gtk.Snapshot()
  p.snapshot(s, px, px)
  const node = s.to_node()
  return node ? r.render_texture(node, null) : null
}

function load(icon: Gio.Icon, px: number): Gdk.Texture | null {
  try {
    const paintable = theme().lookup_by_gicon(icon, px, 1, Gtk.TextDirection.NONE, 0)
    const path = paintable.get_file()?.get_path()
    if (path) return Gdk.Texture.new_for_pixbuf(GdkPixbuf.Pixbuf.new_from_file_at_scale(path, px, px, true))
    return fromPaintable(paintable, px)
  } catch {
    return null
  }
}

function store(id: string, icon: Gio.Icon, px: number): Gdk.Texture | null {
  let t = load(icon, px)
  if (!t && icon.to_string() !== FALLBACK) t = load(new Gio.ThemedIcon({ name: FALLBACK }), px)
  if (cache.size >= CACHE_MAX) cache.delete(cache.keys().next().value!) // the oldest
  cache.set(id, t)
  return t
}

function pump() {
  if (idle || !(queue.length || warm.length)) return
  idle = GLib.idle_add(GLib.PRIORITY_LOW, () => {
    idle = 0
    const job = queue.shift()
    if (job) {
      queued.delete(job.id)
      // iconTextureNow may have loaded it meanwhile
      if (!cache.has(job.id) && store(job.id, job.icon, job.px)) listeners.forEach((f) => f())
    } else {
      const next = warm.shift()
      if (next && !cache.has(next.id)) store(next.id, next.icon, next.px)
    }
    pump()
    return GLib.SOURCE_REMOVE
  })
}

/** the cached texture, or null while it loads (it is queued; `onTexture` fires on arrival) */
export function iconTexture(icon: Gio.Icon, px: number): Gdk.Texture | null {
  if (px <= 0) return null
  const id = idOf(icon, px)
  if (cache.has(id)) return cache.get(id) ?? null
  if (!queued.has(id)) {
    queued.add(id)
    queue.push({ id, icon, px })
    pump()
  }
  return null
}

/** the texture, decoded on the spot if need be (about 2 ms): only for a frame in which nothing moves */
export function iconTextureNow(icon: Gio.Icon, px: number): Gdk.Texture | null {
  if (px <= 0) return null
  const id = idOf(icon, px)
  return cache.has(id) ? (cache.get(id) ?? null) : store(id, icon, px)
}

/** load every size from `from` to `to` device px in the background, so zooming never waits for one */
export function warmIcon(icon: Gio.Icon, from: number, to: number) {
  const span = `${idOf(icon, from)}-${to}`
  if (from <= 0 || warmed.has(span)) return
  warmed.add(span)
  for (let px = from; px <= to; px++) warm.push({ id: idOf(icon, px), icon, px })
  pump()
}

/** the texture if it is already loaded; asks for nothing */
export const iconTextureCached = (icon: Gio.Icon, px: number) => cache.get(idOf(icon, px)) ?? null

/** an app's icon: its desktop entry's, else a theme icon named like the class, else the fallback */
export function iconFor(app: { desktopId: string | null; key: string }): Gio.Icon {
  const own = app.desktopId ? GioUnix.DesktopAppInfo.new(`${app.desktopId.replace(/\.desktop$/, "")}.desktop`)?.get_icon() : null
  return (
    (own ? tileIcon(app.desktopId, own) : null) ??
    appIcon(app.desktopId, app.key.replace(/^class:/, "")) ??
    new Gio.ThemedIcon({ name: FALLBACK })
  )
}

/** does the icon theme draw the Trash in two pieces (can and lid)? Pane does */
export const hasLid = () => theme().has_icon("user-trash-lid") && theme().has_icon("user-trash-can")

export const themed = (name: string): Gio.Icon => new Gio.ThemedIcon({ name })

// thumbnails of minimized windows, by window address (minimize.ts makes the files)
type Thumb = { pixbuf: GdkPixbuf.Pixbuf; full: Gdk.Texture; exact: Gdk.Texture | null }
const thumbs = new Map<string, Thumb>()
export const thumbOf = (address: string) => thumbs.get(address)?.full ?? null
export function setThumb(address: string, path: string) {
  try {
    const whole = GdkPixbuf.Pixbuf.new_from_file(path)!
    const c = thumbCrop(whole.get_width(), whole.get_height())
    const pixbuf = whole.new_subpixbuf(c.x, c.y, c.side, c.side).copy()! // a copy lets the rest go
    thumbs.set(address, { pixbuf, full: Gdk.Texture.new_for_pixbuf(pixbuf), exact: null })
    listeners.forEach((f) => f())
  } catch (e) {
    console.error("dock: thumbnail unreadable", e)
  }
}
export const dropThumb = (address: string) => void thumbs.delete(address)

/** the thumbnail at exactly px×px device px, for the resting dock: sharper than the GPU's scaling */
export function thumbAt(address: string, px: number): Gdk.Texture | null {
  const t = thumbs.get(address)
  if (!t) return null
  if (t.exact?.get_width() !== px) {
    const small = t.pixbuf.scale_simple(px, px, GdkPixbuf.InterpType.BILINEAR)
    t.exact = small && Gdk.Texture.new_for_pixbuf(small)
  }
  return t.exact
}

// a new icon theme invalidates every texture
let hooked = false
export function watchTheme() {
  if (hooked) return
  hooked = true
  theme().connect("changed", () => {
    cache.clear()
    warm.length = 0
    warmed.clear()
    listeners.forEach((f) => f())
  })
}
