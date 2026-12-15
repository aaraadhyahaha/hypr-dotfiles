import GLib from "gi://GLib"
import Gio from "gi://Gio"
import GdkPixbuf from "gi://GdkPixbuf"
import { execAsync } from "ags/process"
import { forget, parseMin, reconcile, record, type MinState } from "./minimizeModel.ts"
import { dropThumb, setThumb } from "./textures.ts"

// Minimized windows: the saved bookkeeping, their thumbnails, and the quiet move to and from the
// hidden workspace. What to minimize or restore, and when, is service.ts.

const RUN = GLib.getenv("XDG_RUNTIME_DIR") ?? GLib.get_tmp_dir()
const STATE = `${RUN}/ags-dock-minimized.json`
const THUMBS = `${RUN}/ags-dock-thumbs`
const THUMB_PX = 480 // the dock shows a part of it (thumbCrop), up to twice the icon size
const CAPTURE_LIMIT = 150 // a slow capture must not hold the window back
const SETTLE = 150 // long enough for Hyprland to have placed the window without animating it

const thumbPath = (address: string) => `${THUMBS}/${address}.png`
const rm = (path: string) => {
  try {
    Gio.File.new_for_path(path).delete(null)
  } catch {
    // already gone
  }
}

// ---------- bookkeeping ----------

function load(): MinState {
  try {
    const [ok, bytes] = GLib.file_get_contents(STATE)
    return parseMin(ok ? new TextDecoder().decode(bytes) : null)
  } catch {
    return {} // nothing was minimized yet
  }
}

let state = load()
let saved = JSON.stringify(state)
let primed = false

export const minState = (): MinState => state

function set(next: MinState) {
  for (const a of Object.keys(state))
    if (!next[a]) {
      dropThumb(a)
      rm(thumbPath(a))
    }
  state = next
  const text = JSON.stringify(next)
  if (text === saved) return
  try {
    GLib.file_set_contents(STATE, new TextEncoder().encode(text)) // atomic
    saved = text
  } catch (e) {
    console.error("dock: saving the minimized windows failed", e)
  }
}

export const putRecord = (address: string, origin: number, hidden: boolean) =>
  set(record(state, address, origin, Date.now(), hidden))
export const dropRecord = (address: string) => set(forget(state, address))

/** after every window query: the windows themselves are the truth */
export function syncRecords(windows: { address: string; workspace: string }[]) {
  set(reconcile(state, windows, Date.now()))
  if (primed) return
  primed = true
  // a shell restart: the thumbnails are still on disk, as may be those of windows closed meanwhile
  try {
    const files = Gio.File.new_for_path(THUMBS).enumerate_children("standard::name", 0, null)
    for (let f = files.next_file(null); f; f = files.next_file(null)) {
      const address = f.get_name().replace(/\.(png|ppm)$/, "")
      if (state[address] && f.get_name().endsWith(".png")) setThumb(address, thumbPath(address))
      else rm(`${THUMBS}/${f.get_name()}`)
    }
  } catch {
    // no thumbnails
  }
}

// ---------- thumbnails ----------

const after = (ms: number) =>
  new Promise<void>((resolve) =>
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      resolve()
      return GLib.SOURCE_REMOVE
    }),
  )

/** scale the full capture down off the main thread and keep it as a small PNG */
function shrink(address: string, full: string) {
  Gio.File.new_for_path(full).read_async(GLib.PRIORITY_DEFAULT, null, (f, r) => {
    try {
      const stream = f!.read_finish(r)
      GdkPixbuf.Pixbuf.new_from_stream_at_scale_async(stream, THUMB_PX, THUMB_PX, true, null, (_s, r2) => {
        try {
          const pixbuf = GdkPixbuf.Pixbuf.new_from_stream_finish(r2)
          if (pixbuf && state[address]) {
            pixbuf.savev(thumbPath(address), "png", ["compression"], ["1"])
            setThumb(address, thumbPath(address))
          }
        } catch (e) {
          console.error("dock: thumbnail failed", e)
        }
        stream.close(null)
        rm(full)
      })
    } catch (e) {
      console.error("dock: thumbnail failed", e)
    }
  })
}

/**
 * Capture a window. Resolves with the step that turns the capture into its thumbnail, to run once the
 * window has its record. Full size, uncompressed: ~25ms, against ~115ms when grim scales it.
 * Without a capture the dock shows the app's icon.
 */
export async function capture(address: string, stableId: string): Promise<() => void> {
  const full = `${THUMBS}/${address}.ppm`
  GLib.mkdir_with_parents(THUMBS, 0o700)
  const shot = execAsync(["grim", "-T", stableId, "-t", "ppm", full]).then(
    () => true,
    (e) => (console.error("dock: capture failed", e), false),
  )
  await Promise.race([shot, after(CAPTURE_LIMIT)])
  return () => void shot.then((ok) => (ok ? shrink(address, full) : rm(full)))
}

// ---------- the move ----------

/**
 * Move windows to a workspace without focus following and without an animation. Hyprland answers "ok"
 * even for a window that is gone, so the caller has to look at the windows again. `focus` takes focus in
 * the same batch: between two calls Hyprland would focus another hidden window and flash its workspace.
 */
export async function moveQuietly(list: { address: string; fullscreen?: boolean }[], workspace: string, focus?: string) {
  const each = (f: (w: string, i: number) => string) => list.map((w, i) => f(`window = "address:${w.address}"`, i))
  const anim = (value: string) => each((w) => `dispatch hl.dsp.window.set_prop({ ${w}, prop = "no_anim", value = "${value}" })`)
  const cmds = [
    ...anim("1"),
    ...each((w, i) => (list[i].fullscreen ? `dispatch hl.dsp.window.fullscreen_state({ ${w}, internal = 0, client = 0 })` : "")).filter(Boolean),
    ...each((w) => `dispatch hl.dsp.window.move({ ${w}, workspace = "${workspace}", follow = false })`),
    ...(focus ? [`dispatch hl.dsp.focus({ window = "address:${focus}" })`] : []),
  ]
  try {
    await execAsync(["hyprctl", "--batch", cmds.join(" ; ")])
  } finally {
    // Hyprland reads no_anim on every frame: cleared at once, the window would still animate
    after(SETTLE).then(() => execAsync(["hyprctl", "--batch", anim("unset").join(" ; ")]).catch(console.error))
  }
}
