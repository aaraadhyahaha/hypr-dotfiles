import GLib from "gi://GLib"
import { Gdk, Gtk } from "ags/gtk4"
import { bloomHead, bloomPills, bloomSwitchRow, setTone } from "../common/bloom"
import { config, update } from "./store.ts"
import { patchFor, ROWS, sliderText, sliderValue } from "./settingsModel.ts"
import type { Row, SliderKey, SwitchKey } from "./settingsModel.ts"

// The dock's settings page, shown in the dock's popover (Menu.tsx) for a separator or the empty dock.
// Plain Gtk widgets, rebuilt on every open: each row reads its value from `config` and writes through
// `update`. They follow `config` only while mapped. The look is the Bloom kit's: pills, switch rows
// and `bloom-slider`.

const COMMIT_IDLE = 300 // a slider moved by keys (no release) commits when it has rested this long

function label(text: string) {
  const l = new Gtk.Label({ label: text, xalign: 0, hexpand: true })
  l.add_css_class("dock-set-label")
  return l
}

function segmentRow(row: Extract<Row, { kind: "segment" }>) {
  const box = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 })
  box.add_css_class("dock-set-row")
  box.append(label(row.label))
  box.append(
    bloomPills({
      items: row.choices,
      value: config.as((c) => String(c[row.key])),
      onPick: (v) => update(patchFor(row.key, v)),
    }),
  )
  return box
}

function switchRow(row: Extract<Row, { kind: "switch" }>) {
  return bloomSwitchRow({
    text: row.label,
    on: config.as((c) => c[row.key]),
    onToggle: () => update(patchFor(row.key, !config.get()[row.key])),
  })
}

// A size change commits on release (like the resize drag): the exclusive zone and the layout must not
// move under the pointer while it is still dragging.
function sliderRow(row: Extract<Row, { kind: "slider" }>, sync: (() => void)[]) {
  const key: SliderKey = row.key
  const scale = new Gtk.Scale({ hexpand: true, drawValue: false, valign: Gtk.Align.CENTER })
  scale.set_range(row.min, row.max)
  scale.set_increments(row.step, row.step * 4)
  scale.set_size_request(150, -1)
  scale.add_css_class("bloom-slider")
  const val = new Gtk.Label({ xalign: 1 })
  val.add_css_class("dock-set-val")
  val.add_css_class("bloom-muted")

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
  const box = new Gtk.Box({ spacing: 12 })
  box.add_css_class("dock-set-row")
  box.add_css_class("bloom-card")
  box.append(label(row.label))
  box.append(scale)
  box.append(val)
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
  const root = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4 })
  root.add_css_class("dock-settings")
  setTone(root, "slate")
  root.append(bloomHead({ title: "Dock", sub: "Settings" }))

  const sync: (() => void)[] = []
  for (const row of ROWS) {
    root.append(row.kind === "segment" ? segmentRow(row) : row.kind === "switch" ? switchRow(row) : sliderRow(row, sync))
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
