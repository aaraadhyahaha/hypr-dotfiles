import GLib from "gi://GLib"
import { settingsWindow, toggleSettings } from "./Settings"

// `ags request settings-bench [warm runs]`: how long the Settings window takes to open, in ms from the toggle.
//   block  the toggle's own work on the main thread
//   paint  its first real frame is drawn
//   shown  the compositor put that frame on screen
// `cold` is the open that builds the window, so it means something only on a freshly started shell.
// Run it in scripts/dock-lab, never in the live shell: it opens and closes the window over and over.

const now = () => GLib.get_monotonic_time() / 1000
const sleep = (ms: number) =>
  new Promise<void>((done) => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done()
      return GLib.SOURCE_REMOVE
    })
  })
const round = (n: number) => Math.round(n * 10) / 10

async function once() {
  const t = now()
  toggleSettings()
  const block = now() - t
  const win = settingsWindow()!
  const clock = win.get_frame_clock()!
  let paint = NaN
  let counter = -1
  let shown = NaN
  const id = clock.connect("after-paint", () => {
    // frames before the compositor has given the window a size draw nothing
    if (counter < 0 && win.get_mapped() && win.get_width() > 0) {
      paint = now() - t
      counter = clock.get_frame_counter()
    }
  })
  const tick = win.add_tick_callback(() => {
    if (counter >= 0 && Number.isNaN(shown)) {
      for (let c = counter; c <= clock.get_frame_counter(); c++) {
        const at = (clock.get_timings(c)?.get_presentation_time() ?? 0) / 1000
        if (at) {
          shown = at - t
          break
        }
      }
    }
    return GLib.SOURCE_CONTINUE
  })
  await sleep(350)
  clock.disconnect(id)
  win.remove_tick_callback(tick)
  const size = `${win.get_width()}x${win.get_height()}`
  win.close()
  await sleep(250) // Hyprland's closing animation
  return { block, paint, shown, size }
}

export async function settingsBench(runs = 20): Promise<string> {
  if (settingsWindow()?.visible) return "close the Settings window first"
  const built = settingsWindow() !== null
  const first = await once()
  const warm: Awaited<ReturnType<typeof once>>[] = []
  for (let i = 0; i < runs; i++) warm.push(await once())
  const stat = (k: "block" | "paint" | "shown") => {
    const s = warm.map((r) => r[k]).filter((n) => !Number.isNaN(n)).sort((a, b) => a - b)
    return { n: s.length, p50: round(s[s.length >> 1] ?? NaN), max: round(s[s.length - 1] ?? NaN) }
  }
  return JSON.stringify(
    {
      size: first.size,
      [built ? "first (already built)" : "cold"]: { block: round(first.block), paint: round(first.paint), shown: round(first.shown) },
      warm: { block: stat("block"), paint: stat("paint"), shown: stat("shown") },
    },
    null,
    1,
  )
}
