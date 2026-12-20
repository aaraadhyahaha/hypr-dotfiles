import app from "ags/gtk4/app"
import { Gtk, Gdk } from "ags/gtk4"
import GLib from "gi://GLib"
import { toggleLauncher } from "./Launcher"

// `ags request launcher-bench [query…]`: times the launcher through its window, its field and its
// key controller only, so the same numbers can be taken before and after a rewrite.
// Run it in scripts/dock-lab, never in the live shell: it opens the launcher and types.

const FRAME = 1000 / 60
const now = () => GLib.get_monotonic_time() / 1000
const sleep = (ms: number) =>
  new Promise<void>((done) => {
    GLib.timeout_add(GLib.PRIORITY_DEFAULT, ms, () => {
      done()
      return GLib.SOURCE_REMOVE
    })
  })

const round = (n: number) => Math.round(n * 10) / 10
function stats(values: number[]) {
  const s = [...values].sort((a, b) => a - b)
  const at = (p: number) => round(s[Math.min(s.length - 1, Math.floor(p * s.length))] ?? 0)
  return { n: s.length, p50: at(0.5), p95: at(0.95), max: at(1) }
}

function find<T extends Gtk.Widget>(root: Gtk.Widget, type: { new (...args: any[]): T }): T | null {
  if (root instanceof type) return root
  for (let c = root.get_first_child(); c; c = c.get_next_sibling()) {
    const hit = find(c, type)
    if (hit) return hit
  }
  return null
}

// every mapped label's text: changes when the results on screen do
function textOf(root: Gtk.Widget): string {
  if (!root.get_mapped()) return ""
  if (root instanceof Gtk.Label) return root.label + "\n"
  let out = ""
  for (let c = root.get_first_child(); c; c = c.get_next_sibling()) out += textOf(c)
  return out
}

export async function launcherBench(queries: string[]): Promise<string> {
  const win = app.get_window("launcher") as Gtk.Window | null
  if (!win) return "no launcher window"
  if (win.visible) toggleLauncher()
  await sleep(600)

  // one sample per painted frame: when it ended and how long the main thread spent on it
  let frames: { end: number; cost: number }[] = []
  let begun = 0
  let clock: Gdk.FrameClock | null = null
  let ids: number[] = []
  let tick = 0
  // frame counter → when the compositor showed it (ms). A painted frame can still be one that was never
  // shown: the first after a window opens runs before the compositor has given it a size
  let shown: { c: number; at: number }[] = []
  const readShown = () => {
    if (!clock) return
    for (let c = Math.max(clock.get_history_start(), clock.get_frame_counter() - 12); c <= clock.get_frame_counter(); c++) {
      const at = (clock.get_timings(c)?.get_presentation_time() ?? 0) / 1000
      if (at && !shown.some((f) => f.c === c)) shown.push({ c, at })
    }
  }
  const watch = () => {
    clock = win.get_frame_clock()!
    ids = [
      clock.connect("before-paint", () => (begun = now())),
      clock.connect("after-paint", () => {
        const end = now()
        frames.push({ end, cost: end - begun })
        readShown()
      }),
    ]
    // keeps the clock running, so a gap between two frames is a missed one and not an idle one
    tick = win.add_tick_callback(() => GLib.SOURCE_CONTINUE)
  }
  const unwatch = () => {
    ids.forEach((id) => clock?.disconnect(id))
    if (tick) win.remove_tick_callback(tick)
    tick = 0
  }
  const frameAfter = (t: number) => frames.find((f) => f.end - f.cost >= t)
  const firstAfter = (t: number) => frameAfter(t)?.end
  const pacing = () => {
    let missed = 0
    for (let i = 1; i < frames.length; i++) {
      missed += Math.max(0, Math.round((frames[i].end - frames[i - 1].end) / FRAME) - 1)
    }
    const shown = Math.max(0, frames.length - 1)
    return { onTime: round((100 * shown) / Math.max(1, shown + missed)), missed, cost: stats(frames.map((f) => f.cost)) }
  }

  // open: the toggle's own work, then when the first frame was painted
  const opens = { block: [] as number[], first: [] as number[], shown: [] as number[], onTime: [] as number[] }
  for (let i = 0; i < 9; i++) {
    frames = []
    shown = []
    const t = now()
    toggleLauncher()
    const block = now() - t
    watch()
    await sleep(500)
    if (i) {
      // the first open is cold: reported apart
      opens.block.push(block)
      opens.first.push((firstAfter(t) ?? NaN) - t)
      opens.onTime.push(pacing().onTime)
      opens.shown.push((shown.find((f) => f.at > t)?.at ?? NaN) - t)
    } else opens.first.push((firstAfter(t) ?? NaN) - t)
    unwatch()
    toggleLauncher()
    await sleep(400)
  }
  const [cold, ...warm] = opens.first

  toggleLauncher()
  await sleep(600)
  const entry = find(win, Gtk.Entry)!
  const keys = [...Array(win.observe_controllers().get_n_items())]
    .map((_, i) => win.observe_controllers().get_item(i))
    .find((c) => c instanceof Gtk.EventControllerKey) as Gtk.EventControllerKey

  // typing: one letter every 90ms; `handler` is the key's own work, `work` adds painting its frame, and
  // `frame` is key → painted, which also waits up to 16.7ms for the next frame to start
  const typing: Record<string, unknown> = {}
  for (const q of queries) {
    entry.set_text(q.startsWith("/") ? "/" : "")
    await sleep(400)
    const letters = q.replace(/^\//, "")
    const handler: number[] = []
    const keysAt: number[] = []
    frames = []
    watch()
    for (let i = 1; i <= letters.length; i++) {
      const t = now()
      entry.set_text(letters.slice(0, i))
      handler.push(now() - t)
      keysAt.push(t)
      await sleep(90)
    }
    const frame = keysAt.map((t) => (firstAfter(t) ?? NaN) - t)
    const work = keysAt.map((t, i) => handler[i] + (frameAfter(t)?.cost ?? NaN))
    const pace = pacing()
    unwatch()

    // settled: the whole query at once, until the text on screen stops changing
    const settled: number[] = []
    for (let i = 0; i < 5; i++) {
      entry.set_text("")
      await sleep(350)
      const t = now()
      entry.set_text(letters)
      let last = textOf(win)
      let changed = now() - t
      while (now() - t < 700) {
        await sleep(4)
        const text = textOf(win)
        if (text !== last) {
          last = text
          changed = now() - t
        }
      }
      settled.push(changed)
    }
    typing[q] = { handler: stats(handler), work: stats(work), frame: stats(frame), ...pace, settled: stats(settled) }
    entry.set_text("")
    keys.emit("key-pressed", Gdk.KEY_BackSpace, 0, 0) // drops a mode tab
  }

  // selection: ↓ at key-repeat speed (30 a second)
  entry.set_text("")
  await sleep(400)
  const handler: number[] = []
  frames = []
  watch()
  for (let i = 0; i < 45; i++) {
    const t = now()
    keys.emit("key-pressed", Gdk.KEY_Down, 0, 0)
    handler.push(now() - t)
    await sleep(33)
  }
  const arrows = { handler: stats(handler), ...pacing() }
  unwatch()
  toggleLauncher()

  return JSON.stringify(
    {
      scale: win.get_surface()?.get_scale() ?? 0,
      open: { cold: round(cold), block: stats(opens.block), first: stats(warm), shown: stats(opens.shown), onTimeWorst: Math.min(...opens.onTime), onTimeMedian: stats(opens.onTime).p50 },
      typing,
      arrows,
    },
    null,
    1,
  )
}
