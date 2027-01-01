import GLib from "gi://GLib"
import Gio from "gi://Gio"
import Gdk from "gi://Gdk?version=4.0"
import Gsk from "gi://Gsk?version=4.0"
import type Gtk from "gi://Gtk?version=4.0"
import Graphene from "gi://Graphene"
import { columnMeans, GLW_HEADER, parseGlwHeader, type Rgb, SAFE_ALPHA, shadeAlpha } from "../bar/menubar/shadeModel.ts"
import { type Box, MARK, markBox } from "../lock/lockModel.ts"

// The wallpaper and the mark as drawn by both ends of the session: the lock screen (lock.screen), which is a
// program of its own, and the shutdown scene (closing). So nothing of the shell may be imported here.

const HOME = GLib.get_home_dir()
const MIN_DIM = 0.3

export const white = (alpha: number) => new Gdk.RGBA({ red: 1, green: 1, blue: 1, alpha })
export const black = (alpha: number) => new Gdk.RGBA({ red: 0, green: 0, blue: 0, alpha })
const box = (x: number, y: number, w: number, h: number) => new Graphene.Rect().init(x, y, w, h)
export const rect = (b: Box) => box(b.x, b.y, b.w, b.h)

export type Wall = { texture: Gdk.Texture | null; dim: number; exact: boolean }

const modified = (path: string) => {
  try {
    return Gio.File.new_for_path(path).query_info("time::modified", 0, null).get_attribute_uint64("time::modified")
  } catch {
    return 0
  }
}

/** what `output` shows, and how much the lock screen darkens it */
export function wallpaper(output: string | null): Wall {
  const last = `${HOME}/.cache/last_wall`
  // what awww shows, pixel for pixel (menubar/backdrop.ts writes it); older than the last change: not this wallpaper's
  const glw = `${GLib.get_user_cache_dir()}/ags-glass/${output}.glw`
  try {
    if (modified(glw) && modified(glw) >= modified(last)) {
      const all = GLib.MappedFile.new(glw, false).get_bytes()
      const head = parseGlwHeader(GLib.Bytes.new_from_bytes(all, 0, GLW_HEADER).toArray())
      if (head && all.get_size() >= GLW_HEADER + head.width * head.height * 4) {
        const { width, height } = head
        const pixels = GLib.Bytes.new_from_bytes(all, GLW_HEADER, width * height * 4)
        const behind: Rgb[] = [] // the clock and the date
        for (let y = 0.2; y < 0.52; y += 0.04) {
          const row = GLib.Bytes.new_from_bytes(pixels, Math.floor(height * y) * width * 4, width * 4).toArray()
          behind.push(...columnMeans(row, width, 1, 12).slice(3, 9))
        }
        const texture = Gdk.MemoryTexture.new(width, height, Gdk.MemoryFormat.R8G8B8A8_PREMULTIPLIED, pixels, width * 4)
        return { texture, dim: Math.max(MIN_DIM, shadeAlpha(behind)), exact: true }
      }
    }
  } catch (e) {
    console.warn("wallpaper cache:", e)
  }
  try {
    const [, text] = GLib.file_get_contents(last)
    return { texture: Gdk.Texture.new_from_filename(new TextDecoder().decode(text).trim()), dim: SAFE_ALPHA, exact: false }
  } catch {
    return { texture: null, dim: 0, exact: false } // black
  }
}

/** the wallpaper over a whole w × h surface, darkened by `dim` */
export function paintWall(s: Gtk.Snapshot, wall: Wall, w: number, h: number, dim = wall.dim) {
  s.append_color(black(1), box(0, 0, w, h))
  const { texture, exact } = wall
  if (texture) {
    const [tw, th] = [texture.get_width(), texture.get_height()]
    const k = Math.max(w / tw, h / th)
    const at = exact ? box(0, 0, w, h) : box((w - tw * k) / 2, (h - th * k) / 2, tw * k, th * k)
    s.push_clip(box(0, 0, w, h))
    s.append_scaled_texture(texture, exact ? Gsk.ScalingFilter.LINEAR : Gsk.ScalingFilter.TRILINEAR, at)
    s.pop()
    s.append_color(black(dim), box(0, 0, w, h))
  }
}

/** the mark on black */
export function paintMark(s: Gtk.Snapshot, w: number, h: number) {
  s.append_color(black(1), box(0, 0, w, h))
  for (const part of [...MARK.bars, MARK.block]) s.append_color(white(1), rect(markBox(part, { w, h })))
}
