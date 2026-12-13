import GLib from "gi://GLib"
import { Gdk, Gtk } from "ags/gtk4"
import { config, update } from "./store.ts"
import { patchFor, ROWS, sliderText, sliderValue } from "./settingsModel.ts"
import type { Row, SliderKey, SwitchKey } from "./settingsModel.ts"

// The dock's settings page, shown in the dock's popover (Menu.tsx) for a separator or the empty dock.
// Plain Gtk widgets, rebuilt on every open: each row reads its value from `config` and writes through
// `update`. They follow `config` only while mapped. The look is the Control Center's: its segments
// (`cc-seg`), switches (`switch`) and sliders (`cc-slider`).

const COMMIT_IDLE = 300 // a slider moved by keys (no release) commits when it has rested this long

function label(text: string) {
  const l = new Gtk.Label({ label: text, xalign: 0, hexpand: true })
  l.add_css_class("dock-set-label")
  return l
}

function rowBox(text: string, ...controls: Gtk.Widget[]) {
  const b = new Gtk.Box({ spacing: 12 })
  b.add_css_class("dock-set-row")
  b.append(label(text))
  for (const c of controls) b.append(c)
  return b
}

function segmentRow(row: Extract<Row, { kind: "segment" }>, sync: (() => void)[]) {
  const box = new Gtk.Box({ homogeneous: true })
  box.add_css_class("dock-set-seg")
  const buttons = row.choices.map((c) => {
    const b = new Gtk.Button({ label: c.text })
    b.add_css_class("cc-seg")
    b.connect("clicked", () => update(patchFor(row.key, c.value)))
    box.append(b)
    return [c.value, b] as const
  })
  sync.push(() => {
    for (const [v, b] of buttons) (config.get()[row.key] === v ? b.add_css_class("on") : b.remove_css_class("on"))
  })
  return rowBox(row.label, box)
}

// the Control Center's 40x22 pill (Switch.tsx), built by hand: no bindings to clean up
function switchRow(row: Extract<Row, { kind: "switch" }>, sync: (() => void)[]) {
  const knob = new Gtk.Box({ halign: Gtk.Align.START })
  knob.add_css_class("knob")
  const b = new Gtk.Button({ valign: Gtk.Align.CENTER, child: knob })
  b.add_css_class("switch")
  b.add_css_class("glass-solid")
  b.connect("clicked", () => update(patchFor(row.key, !config.get()[row.key])))
  sync.push(() => {
    const on = config.get()[row.key]
    on ? b.add_css_class("on") : b.remove_css_class("on")
    knob.halign = on ? Gtk.Align.END : Gtk.Align.START
  })
  return rowBox(row.label, b)
}

// A size change commits on release (like the resize drag): the exclusive zone and the layout must not
// move under the pointer while it is still dragging.
function sliderRow(row: Extract<Row, { kind: "slider" }>, sync: (() => void)[]) {
  const key: SliderKey = row.key
  const scale = new Gtk.Scale({ hexpand: true, drawValue: false, valign: Gtk.Align.CENTER })
  scale.set_range(row.min, row.max)
  scale.set_increments(row.step, row.step * 4)
  scale.set_size_request(150, -1)
  const val = new Gtk.Label({ xalign: 1 })
  val.add_css_class("cc-slider-val")

  let pending: number | null = null
  let down = false
  let timer = 0
  const stop = () => {
    if (timer) GLib.source_remove(timer)
    timer = 0
  }
  const commit = () => {
    stop()
    if (pending === null) return
    const v = pending
    pending = null
    update(patchFor(key, v))
  }
  const arm = () => {
    stop()
    timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, COMMIT_IDLE, () => {
      timer = 0
      commit()
      return GLib.SOURCE_REMOVE
    })
  }
  // change-value fires only for user input, so syncing from the config never writes back
  scale.connect("change-value", (_s, _t, v: number) => {
    pending = sliderValue(key, v)
    val.set_label(sliderText(key, pending))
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
      commit()
    }
    return false
  })
  scale.add_controller(raw)
  scale.connect("unmap", () => {
    stop()
    commit() // closing the popover with the pointer still down must not lose the value
  })

  sync.push(() => {
    if (pending !== null) return
    const v = config.get()[key]
    scale.set_value(v)
    val.set_label(sliderText(key, v))
  })
  const box = rowBox(row.label, scale, val)
  box.add_css_class("cc-slider")
  if (row.needs) {
    const need = row.needs as SwitchKey
    sync.push(() => {
      const on = config.get()[need]
      scale.set_sensitive(on)
      box.set_opacity(on ? 1 : 0.5)
    })
  }
  return box
}

export function buildSettings(): Gtk.Widget {
  const root = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 2 })
  root.add_css_class("dock-settings")
  const title = new Gtk.Label({ label: "Dock Settings", xalign: 0 })
  title.add_css_class("dock-menu-title")
  root.append(title)

  const sync: (() => void)[] = []
  for (const row of ROWS) {
    root.append(row.kind === "segment" ? segmentRow(row, sync) : row.kind === "switch" ? switchRow(row, sync) : sliderRow(row, sync))
  }
  const refresh = () => sync.forEach((f) => f())
  refresh()

  let unsub: (() => void) | null = null
  root.connect("map", () => {
    unsub ??= config.subscribe(refresh)
    refresh()
  })
  root.connect("unmap", () => {
    unsub?.()
    unsub = null
  })
  return root
}
