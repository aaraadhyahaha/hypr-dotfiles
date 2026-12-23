import Gio from "gi://Gio"
import GLib from "gi://GLib"
import GdkPixbuf from "gi://GdkPixbuf"

// Pictures of windows, wherever they are (other workspaces, the hidden one): minimize.ts and Previews.tsx.

export const RUN = GLib.getenv("XDG_RUNTIME_DIR") ?? GLib.get_tmp_dir()

export const rm = (path: string) => {
  try {
    Gio.File.new_for_path(path).delete(null)
  } catch {
    // already gone
  }
}

// Starting a process from the shell blocks it for 9 to 20ms, a dropped frame per window. So one small `sh` is
// kept and starts grim itself, all captures at once; it ends with the shell, when its stdin closes.
const HELPER = `while read -r n id type path; do
  { case $type in png) grim -T "$id" -t png -l 0 "$path" ;; *) grim -T "$id" -t ppm "$path" ;; esac && echo "$n ok" || echo "$n failed"; } </dev/null &
done`
let helper: { stdin: Gio.OutputStream; jobs: Map<number, (ok: boolean) => void> } | null = null
let asked = 0

function start() {
  const { STDIN_PIPE, STDOUT_PIPE } = Gio.SubprocessFlags
  const proc = Gio.Subprocess.new(["sh", "-c", HELPER], STDIN_PIPE | STDOUT_PIPE)
  const h = { stdin: proc.get_stdin_pipe()!, jobs: new Map<number, (ok: boolean) => void>() }
  const out = new Gio.DataInputStream({ baseStream: proc.get_stdout_pipe()! })
  const next = () =>
    out.read_line_async(GLib.PRIORITY_DEFAULT, null, (_s, r) => {
      let line: string | null = null
      try {
        line = out.read_line_finish_utf8(r)[0]
      } catch (e) {
        console.error("dock: capture helper unreadable", e)
      }
      if (line === null) {
        // it is gone: nothing it still had will come, and the next capture starts another
        if (helper === h) helper = null
        for (const done of h.jobs.values()) done(false)
        h.jobs.clear()
        return
      }
      const [n, result] = line.split(" ")
      h.jobs.get(Number(n))?.(result === "ok")
      h.jobs.delete(Number(n))
      next()
    })
  next()
  return h
}

/**
 * Full size and uncompressed: ~25ms, against ~115ms when grim scales it. PPM has no alpha; the effects
 * ask for PNG where a window needs its own. Resolves false when it fails.
 */
export const shoot = (stableId: string, path: string, type: "ppm" | "png" = "ppm"): Promise<boolean> =>
  new Promise((resolve) => {
    const n = ++asked
    try {
      helper ??= start()
      helper.jobs.set(n, (ok) => {
        if (!ok) console.error(`dock: capture of ${stableId} failed`)
        resolve(ok)
      })
      helper.stdin.write_all(new TextEncoder().encode(`${n} ${stableId} ${type} ${path}\n`), null)
    } catch (e) {
      console.error("dock: capture failed", e)
      helper?.jobs.delete(n)
      helper = null
      resolve(false)
    }
  })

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
