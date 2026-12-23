import GLib from "gi://GLib"
import AstalHyprland from "gi://AstalHyprland"
import Gio from "gi://Gio"
import { readText, saveText } from "../../service/stateFile"
import { forget, parseMin, reconcile, record, type MinState } from "./minimizeModel.ts"
import { decode, rm, RUN, shoot } from "./capture.ts"
import { dropThumb, setThumb } from "./textures.ts"

// Minimized windows: the saved bookkeeping, their thumbnails, and the quiet move to and from the
// hidden workspace. What to minimize or restore, and when, is service.ts.

const STATE = `${RUN}/ags-dock-minimized.json`
const THUMBS = `${RUN}/ags-dock-thumbs`
const THUMB_PX = 480 // the dock shows a part of it (thumbCrop), up to twice the icon size
const CAPTURE_LIMIT = 150 // a slow capture must not hold the window back
const SETTLE = 150 // long enough for Hyprland to have placed the window without animating it

const thumbPath = (address: string) => `${THUMBS}/${address}.png`

// ---------- bookkeeping ----------

let state = parseMin(readText(STATE))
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
  if (saveText(STATE, text, "dock: minimized windows")) saved = text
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

/** keep the full capture as a small PNG */
async function shrink(address: string, full: string) {
  const pixbuf = await decode(full, THUMB_PX, THUMB_PX)
  if (!pixbuf || !state[address]) return
  try {
    pixbuf.savev(thumbPath(address), "png", ["compression"], ["1"])
    setThumb(address, thumbPath(address))
  } catch (e) {
    console.error("dock: thumbnail failed", e)
  }
}

/** the thumbnail from an effect that has the window's picture already (Effect.ts `thumbnail`) */
export async function keepThumb(address: string, save: (path: string, max: number) => Promise<boolean>) {
  GLib.mkdir_with_parents(THUMBS, 0o700)
  if ((await save(thumbPath(address), THUMB_PX)) && state[address]) setThumb(address, thumbPath(address))
  else rm(thumbPath(address))
}

/**
 * Capture a window. Resolves with `make`, the step that turns the capture into its thumbnail, to run once
 * the window has its record.
 * Without a capture the dock shows the app's icon.
 */
export async function capture(address: string, stableId: string) {
  const full = `${THUMBS}/${address}.ppm`
  GLib.mkdir_with_parents(THUMBS, 0o700)
  const shot = shoot(stableId, full)
  await Promise.race([shot, after(CAPTURE_LIMIT)])
  return () => void shot.then((ok) => (ok ? shrink(address, full) : rm(full)))
}

// ---------- the move ----------

/** hyprctl without the process: starting one costs 10 to 20ms, which an effect's first frame would wait for */
export const ask = (message: string) =>
  new Promise<string>((resolve, reject) =>
    AstalHyprland.get_default().message_async(message, (h, res) => {
      try {
        resolve(h!.message_finish(res))
      } catch (e) {
        reject(e)
      }
    }),
  )

/**
 * `cmds` as one hyprctl batch that leaves the cursor where it is: Hyprland warps it to a window it
 * focuses, so warping is off for this batch only, unless the user's config already has it off. Warping
 * it back afterwards does not work: the compositor keeps sending scroll to the window under the new
 * position until the next motion.
 */
export async function batchStill(cmds: string[]) {
  const set = (on: boolean) => `eval hl.config({ cursor = { no_warps = ${on} } })`
  const off = JSON.parse(await ask("j/getoption cursor:no_warps")).bool
  await ask(`[[BATCH]]${(off ? cmds : [set(true), ...cmds, set(false)]).join(" ; ")}`)
}

/**
 * Move windows to a workspace without focus following and without an animation. Hyprland answers "ok"
 * even for a window that is gone, so the caller has to look at the windows again. `focus` takes focus in
 * the same batch: between two calls Hyprland would focus another hidden window and flash its workspace.
 * `still`: that focus leaves the cursor alone.
 */
export async function moveQuietly(
  list: { address: string; fullscreen?: boolean }[],
  workspace: string,
  focus?: string,
  still = false,
  first: string[] = [], // run in the same batch, before the move
) {
  const each = (f: (w: string, i: number) => string) => list.map((w, i) => f(`window = "address:${w.address}"`, i))
  const anim = (value: string) => each((w) => `dispatch hl.dsp.window.set_prop({ ${w}, prop = "no_anim", value = "${value}" })`)
  const cmds = [
    ...first,
    ...anim("1"),
    ...each((w, i) => (list[i].fullscreen ? `dispatch hl.dsp.window.fullscreen_state({ ${w}, internal = 0, client = 0 })` : "")).filter(Boolean),
    ...each((w) => `dispatch hl.dsp.window.move({ ${w}, workspace = "${workspace}", follow = false })`),
    ...(focus ? [`dispatch hl.dsp.focus({ window = "address:${focus}" })`] : []),
  ]
  try {
    await (still ? batchStill(cmds) : ask(`[[BATCH]]${cmds.join(" ; ")}`))
  } finally {
    // Hyprland reads no_anim on every frame: cleared at once, the window would still animate
    after(SETTLE).then(() => ask(`[[BATCH]]${anim("unset").join(" ; ")}`).catch(console.error))
  }
}
