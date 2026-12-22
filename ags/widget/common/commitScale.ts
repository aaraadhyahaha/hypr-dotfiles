import GLib from "gi://GLib"
import { Gdk, Gtk } from "ags/gtk4"

const COMMIT_IDLE = 300 // a slider moved by keys (no release) commits when it has rested this long

// A scale that commits on release: `show` follows the pointer, `commit` runs once the drag is over (or
// the keys rest, or the scale goes away), so nothing can move under the pointer while it is dragging.
// With `live`, `commit` also runs on every step. Returns `sync`, which puts a value from outside on the scale; it waits while the user is moving it.
export function commitScale(
  scale: Gtk.Scale,
  { snap, show, commit, live = false }: { snap: (raw: number) => number; show: (v: number) => void; commit: (v: number) => void; live?: boolean },
): (v: number) => void {
  let pending: number | null = null
  let down = false
  let timer = 0
  const stop = () => {
    if (timer) GLib.source_remove(timer)
    timer = 0
  }
  const flush = () => {
    stop()
    if (pending === null) return
    const v = pending
    pending = null
    commit(v)
  }
  const arm = () => {
    stop()
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COMMIT_IDLE, () => {
      timer = 0
      flush()
      return GLib.SOURCE_REMOVE
    })
  }
  // change-value fires only for user input, so syncing never writes back
  scale.connect("change-value", (_s, _t, v: number) => {
    pending = snap(v)
    show(pending)
    if (live) commit(pending)
    if (!down) arm()
    return false
  })
  // the range's own drag gesture claims the sequence, so a click gesture never sees the release:
  // read the raw events instead (capture phase, so they arrive before the range's)
  const raw = new Gtk.EventControllerLegacy({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  raw.connect("event", (_c, ev: Gdk.Event) => {
    const t = ev.get_event_type()
    if (t === Gdk.EventType.BUTTON_PRESS || t === Gdk.EventType.TOUCH_BEGIN) {
      down = true
      stop()
    } else if (t === Gdk.EventType.BUTTON_RELEASE || t === Gdk.EventType.TOUCH_END || t === Gdk.EventType.TOUCH_CANCEL) {
      down = false
      flush()
    }
    return false
  })
  scale.add_controller(raw)
  scale.connect("unmap", () => {
    down = false
    flush() // closing with the pointer still down must not lose the value
  })
  return (v) => {
    if (pending !== null) return
    scale.set_value(v)
    show(v)
  }
}
