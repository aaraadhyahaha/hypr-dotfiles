import GLib from "gi://GLib"
import type Gio from "gi://Gio"
import type { Gdk } from "ags/gtk4"

const MAX = 4096 // an app id; anything longer isn't one

/**
 * Read a drop's payload in one mime type as text. A `Gtk.DropTarget` only takes types GDK can turn
 * into a GType, so the launcher's own mime type (see `APP_MIME`) is read by hand. Async: the data
 * comes from the dragging side's main loop, which here is our own. Calls `done(null)` when it can't.
 */
export function readDropText(drop: Gdk.Drop, mime: string, done: (text: string | null) => void) {
  drop.read_async([mime], GLib.PRIORITY_DEFAULT, null, (_d, res) => {
    let stream: Gio.InputStream | null = null
    try {
      stream = drop.read_finish(res)[0]
    } catch {
      // unreadable
    }
    if (!stream) return done(null)
    const input = stream
    const chunks: Uint8Array[] = []
    let size = 0
    const next = () =>
      input.read_bytes_async(512, GLib.PRIORITY_DEFAULT, null, (s, r) => {
        try {
          const bytes = s!.read_bytes_finish(r)
          if (bytes.get_size() > 0) {
            const chunk = bytes.toArray()
            chunks.push(chunk)
            size += chunk.length
            if (size <= MAX) return next()
          }
        } catch {
          done(null)
          return
        }
        input.close_async(GLib.PRIORITY_DEFAULT, null, null)
        if (size > MAX) return done(null)
        const all = new Uint8Array(size)
        let at = 0
        for (const c of chunks) {
          all.set(c, at)
          at += c.length
        }
        done(new TextDecoder().decode(all))
      })
    next()
  })
}
