import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { execAsync } from "ags/process"
import { readFile } from "ags/file"
import { MOTION } from "../../common/motion"
import { parseAwwwCache, parseAwwwQuery, physicalDim, settleDelay } from "./awwwModel"

// The wallpaper exactly as awww shows it on an output, for the bar's shade (shade.ts) and the lock screen, which
// reads the same file (common/wall.ts). glass-wallprep (native/wallprep; the name is from the glass it was made for) decodes the image at native resolution and applies
// awww's resize (crop/cover, centred, Lanczos3 by default) with awww's own crates, so the file
// holds the very pixels on screen, in physical px.

const CACHE = `${GLib.get_user_cache_dir()}/ags-glass`
const AWWW = `${GLib.get_user_cache_dir()}/awww`
const TIMING = {
  // awww's --transition-duration in ~/.config/hypr/scripts/wallpaper-set.sh: a new wallpaper counts only once
  // the transition has finished drawing it
  transition: 1600,
  margin: 50, // a few frames of slack at awww's --transition-fps 60, plus scheduling noise
  debounce: MOTION.fast, // one cache write fires several file events
}
const PREP = `${GLib.get_home_dir()}/.local/bin/glass-wallprep`

// awww keeps one cache dir per version (~/.cache/awww/0.12.1/<output>); the newest is live
function awwwCacheDir(): string | null {
  try {
    const en = Gio.File.new_for_path(AWWW).enumerate_children("standard::name,time::modified", 0, null)
    let best: [string, number] | null = null
    for (let i = en.next_file(null); i; i = en.next_file(null)) {
      const t = i.get_modification_date_time()?.to_unix() ?? 0
      if (i.get_file_type() === Gio.FileType.DIRECTORY && (!best || t > best[1])) best = [i.get_name(), t]
    }
    return best ? `${AWWW}/${best[0]}` : null
  } catch {
    return null
  }
}

function mtimeMs(path: string): number | null {
  try {
    const info = Gio.File.new_for_path(path).query_info("time::modified,time::modified-usec", 0, null)
    const dt = info.get_modification_date_time()
    return dt ? dt.to_unix() * 1000 + Math.floor(dt.get_microsecond() / 1000) : null
  } catch {
    return null
  }
}

export type Prepared = { path: string; image: string; width: number; height: number }

// Prepares run one at a time (two writing a file at once fail), and an unchanged wallpaper is decoded only once.
let queue: Promise<unknown> = Promise.resolve()
const written = new Map<string, string>() // output → the arguments of the file on disk

// Writes ~/.cache/ags-glass/<output>.glw for what awww shows on `output` now.
export function prepare(output: string): Promise<Prepared | null> {
  const next = queue.then(() => write(output))
  queue = next.catch(() => {})
  return next
}

async function write(output: string): Promise<Prepared | null> {
  const q = parseAwwwQuery(await execAsync(["awww", "query"])).find((o) => o.name === output)
  if (!q?.image) return null
  const dir = awwwCacheDir()
  let mode = { resize: "crop", gravity: "center", filter: "Lanczos3" } // awww's defaults
  if (dir) {
    try {
      const c = parseAwwwCache(readFile(`${dir}/${output}`))
      if (c?.image === q.image) mode = c
    } catch {}
  }
  const [width, height] = physicalDim(q.width, q.height, q.scale)
  GLib.mkdir_with_parents(CACHE, 0o700)
  const path = `${CACHE}/${output}.glw`
  const args = [q.image, `${width}`, `${height}`, mode.resize, mode.gravity, mode.filter, "000000ff", path]
  const key = `${args.join("\n")}\n${mtimeMs(q.image)}`
  if (written.get(output) !== key || !GLib.file_test(path, GLib.FileTest.EXISTS)) {
    await execAsync([PREP, ...args])
    written.set(output, key)
  }
  return { path, image: q.image, width, height }
}

// How long until the transition that put the current image up has finished drawing.
export function remainingTransition(output: string): number {
  const dir = awwwCacheDir()
  const t = dir ? mtimeMs(`${dir}/${output}`) : null
  if (t === null) return 0
  return settleDelay(Date.now() - t, TIMING.transition, TIMING.margin)
}

// Calls `ready(prepared)` with the wallpaper of `output` now, and again after each change,
// once awww's transition has finished. awww rewrites its cache file for the output right
// before it hands the new image to the daemon, so that write marks the transition start.
export function watchBackdrop(output: string, ready: (p: Prepared | null) => void) {
  let gen = 0
  const run = async () => {
    const mine = ++gen
    let p: Prepared | null = null
    try {
      p = await prepare(output) // runs while the transition is still drawing
    } catch (e) {
      console.error(`menubar: preparing the wallpaper failed: ${e}`)
    }
    const fire = () => mine === gen && ready(p)
    // measured from awww's cache write, so prepare()'s own time is already counted
    const rest = remainingTransition(output)
    if (rest > 0) GLib.timeout_add(GLib.PRIORITY_DEFAULT, rest, () => (fire(), GLib.SOURCE_REMOVE))
    else fire()
  }
  run()

  const dir = awwwCacheDir() ?? AWWW
  const mon = Gio.File.new_for_path(dir).monitor_directory(Gio.FileMonitorFlags.NONE, null)
  let pending = 0
  mon.connect("changed", (_m, file) => {
    if (file.get_basename() !== output) return
    // one write = several events; take the burst as one change
    if (pending) GLib.source_remove(pending)
    pending = GLib.timeout_add(GLib.PRIORITY_DEFAULT, TIMING.debounce, () => {
      pending = 0
      run()
      return GLib.SOURCE_REMOVE
    })
  })
  return { monitor: mon, reload: run }
}
