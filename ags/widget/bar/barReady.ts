import { Gtk } from "ags/gtk4"
import { createState } from "ags"
import GLib from "gi://GLib"
import { focusMode } from "../../service/focusMode"

// Whether a bar has painted since it was last shown, so its exclusive zone is in place. The desktop
// maps after it: mapped earlier it gets the full screen first, then shrinks, and the widgets jump.

const [barReady, setBarReady] = createState(false)
export { barReady }

// a bar that never paints (monitor off, a failed glass) must not keep the desktop away
const GIVE_UP = 1500
let fallback = 0

function waitForBar() {
  if (fallback) GLib.source_remove(fallback)
  fallback = GLib.timeout_add(GLib.PRIORITY_DEFAULT, GIVE_UP, () => {
    fallback = 0
    if (!focusMode.get()) setBarReady(true)
    return GLib.SOURCE_REMOVE
  })
}
waitForBar()
focusMode.subscribe(() => (focusMode.get() ? setBarReady(false) : waitForBar()))

export function reportBar(win: Gtk.Window) {
  const watch = () => {
    const clock = win.get_frame_clock()
    if (!clock) return
    const id = clock.connect("after-paint", () => {
      clock.disconnect(id)
      if (win.get_mapped() && !focusMode.get()) setBarReady(true)
    })
  }
  win.connect("map", watch)
  if (win.get_mapped()) watch()
}
