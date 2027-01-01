import GLib from "gi://GLib"
import { Gdk, Gtk } from "ags/gtk4"
import { MOTION } from "./motion"

// The one selected row of a context menu (core.context-menu), as macOS does it: the pointer and the
// arrow keys move the same highlight, and it changes in a single frame. Nothing here or in
// _contextmenu.scss may animate it: the missing transition is the feel.
//
// It is the class `selected`, not :hover, so a resting pointer can't keep a second row lit while
// the keys move on.

export type MenuSelection = {
  /** the rows were replaced; `keep`: the same page again, so a key-driven selection stays in place */
  refilled(keep: boolean): void
  /** rows move without the pointer moving (a scroll, the entrance): follow what is under it */
  follow(): void
  /** the chosen row blinks, the menu closes, then `act` runs */
  choose(act: () => void): void
}

const isRow = (w: Gtk.Widget | null): w is Gtk.Button => w instanceof Gtk.Button && w.has_css_class("bloom-row")
const MOVES = [Gdk.KEY_Up, Gdk.KEY_Down, Gdk.KEY_KP_Up, Gdk.KEY_KP_Down, Gdk.KEY_Tab, Gdk.KEY_ISO_Left_Tab]
const SIDEWAYS = [Gdk.KEY_Left, Gdk.KEY_Right, Gdk.KEY_KP_Left, Gdk.KEY_KP_Right] // in a grid of rows (dock stacks)
const PICKS = [Gdk.KEY_Return, Gdk.KEY_KP_Enter, Gdk.KEY_space]

export function menuSelection(pop: Gtk.Popover, panel: Gtk.Widget): MenuSelection {
  let selected: Gtk.Button | null = null
  let index = -1 // of `selected`, to find its place again after a refill
  let pointer: { x: number; y: number } | null = null // in `pop`, which never moves; null outside
  let byKeys = false // the keys moved last: a resting pointer has no say
  let until = 0
  let tick = 0
  let blinking = false

  const rows = () => {
    const found: Gtk.Button[] = []
    const walk = (w: Gtk.Widget) => {
      if (isRow(w)) {
        if (w.get_mapped() && w.is_sensitive()) found.push(w)
      } else for (let c = w.get_first_child(); c; c = c.get_next_sibling()) walk(c)
    }
    walk(panel)
    return found
  }

  const select = (row: Gtk.Button | null) => {
    if (row === selected) return
    selected?.remove_css_class("selected")
    selected = row
    row?.add_css_class("selected")
    index = row && byKeys ? rows().indexOf(row) : -1
  }

  // the row under the pointer; a disabled row, a separator or a header is none
  const point = () => {
    if (blinking || byKeys) return
    let w = pointer ? pop.pick(pointer.x, pointer.y, Gtk.PickFlags.DEFAULT) : null
    while (w && w !== pop && !isRow(w)) w = w.get_parent()
    select(isRow(w) ? w : null)
  }

  const follow = (ms: number = MOTION.fast) => {
    until = Math.max(until, GLib.get_monotonic_time() / 1000 + ms)
    tick ||= pop.add_tick_callback(() => {
      point()
      if (GLib.get_monotonic_time() / 1000 < until) return GLib.SOURCE_CONTINUE
      tick = 0
      return GLib.SOURCE_REMOVE
    })
  }

  const motion = new Gtk.EventControllerMotion({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  const moved = (_c: unknown, x: number, y: number) => {
    // GTK repeats the last position when widgets move under it: that is not the user moving
    if (pointer && pointer.x === x && pointer.y === y) return
    pointer = { x, y }
    byKeys = false
    point()
  }
  motion.connect("enter", moved)
  motion.connect("motion", moved)
  motion.connect("leave", () => {
    pointer = null
    point()
  })
  pop.add_controller(motion)

  const focus = () => pop.get_root()?.get_focus() ?? null
  const keys = new Gtk.EventControllerKey({ propagationPhase: Gtk.PropagationPhase.CAPTURE })
  keys.connect("key-pressed", (_c, key: number) => {
    const inGrid = (selected ?? focus())?.get_parent() instanceof Gtk.Grid
    const move = MOVES.includes(key) || (inGrid && SIDEWAYS.includes(key))
    if (blinking) return true
    if (!move && !PICKS.includes(key)) return false
    const at = focus()
    if (at instanceof Gtk.Text) return false // typing in a form: a space there must not pick the row under the pointer
    if (!selected) {
      // GTK focuses a row as the menu opens, unseen: the first key shows it and does no more
      if (isRow(at)) {
        byKeys = true
        select(at)
        return true
      }
    } else if (!move) {
      // not the button's own activation, which holds it down for 250ms first
      selected.emit("clicked")
      return true
    } else selected.grab_focus() // go on from where the pointer left it
    if (!move) return false
    byKeys = true
    // GTK moves the focus after this; the selection goes with it before the next frame
    GLib.idle_add(GLib.PRIORITY_HIGH, () => {
      const now = focus()
      if (byKeys && !blinking) select(isRow(now) ? now : null)
      return GLib.SOURCE_REMOVE
    })
    return false
  })
  pop.add_controller(keys)

  pop.connect("show", () => {
    byKeys = false
    follow(2 * MOTION.enter) // the rows slide in under a resting pointer
  })
  pop.connect("closed", () => {
    pointer = null
    byKeys = false
    select(null)
  })

  return {
    refilled(keep) {
      const place = keep ? index : 0
      selected = null
      index = -1
      if (!pop.visible) return
      if (!byKeys) return follow()
      // the new rows aren't mapped until the panel is, which it is here
      const all = rows()
      const row = all[Math.min(Math.max(place, 0), all.length - 1)]
      row?.grab_focus()
      select(row ?? null)
    },
    follow: () => follow(),
    choose(act) {
      if (blinking) return
      const row = selected
      const done = () => {
        blinking = false
        pop.popdown()
        act()
      }
      if (!row) return done()
      blinking = true
      row.remove_css_class("selected")
      const half = MOTION.fast / 2
      GLib.timeout_add(GLib.PRIORITY_DEFAULT, half, () => {
        if (row === selected) row.add_css_class("selected")
        GLib.timeout_add(GLib.PRIORITY_DEFAULT, half, () => (done(), GLib.SOURCE_REMOVE))
        return GLib.SOURCE_REMOVE
      })
    },
  }
}
