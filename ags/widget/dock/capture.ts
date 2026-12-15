import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"
import { execAsync } from "ags/process"

// Pictures of windows, wherever they are (other workspaces, the hidden one): minimize.ts and Previews.tsx.

export const RUN = GLib.getenv("XDG_RUNTIME_DIR") ?? GLib.get_tmp_dir()

export const rm = (path: string) => {
  try {
    Gio.File.new_for_path(path).delete(null)
  } catch {
    // already gone
  }
}

/** Full size and uncompressed: ~25ms, against ~115ms when grim scales it. Resolves false when it fails. */
export const shoot = (stableId: string, path: string): Promise<boolean> =>
  execAsync(["grim", "-T", stableId, "-t", "ppm", path]).then(
    () => true,
    (e) => (console.error("dock: capture failed", e), false),
  )

/** read a capture scaled into w×h off the main thread, and delete its file */
export function decode(path: string, w: number, h: number): Promise<GdkPixbuf.Pixbuf | null> {
  return new Promise((resolve) => {
    const fail = (e: unknown) => {
      console.error("dock: capture unreadable", e)
      rm(path)
      resolve(null)
    }
    Gio.File.new_for_path(path).read_async(GLib.PRIORITY_DEFAULT, null, (f, r) => {
      try {
        const stream = f!.read_finish(r)
        GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, w, h, true, null, (_s, r2) => {
          try {
            const pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(r2)
            stream.close(null)
            rm(path)
            resolve(pixbuf)
          } catch (e) {
            fail(e)
          }
        })
      } catch (e) {
        fail(e)
      }
    })
  })
}
