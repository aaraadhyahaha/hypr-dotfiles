import { Gtk } from "ags/gtk4"
import { bloomHead, bloomPills, bloomSwitchRow, setTone } from "../common/bloom"
import { commitScale } from "../common/commitScale"
import { config, update } from "./store.ts"
import { patchFor, ROWS, sliderText, sliderValue } from "./settingsModel.ts"
import type { Row, SliderKey, SwitchKey } from "./settingsModel.ts"

// The dock's settings page, shown in the dock's popover (Menu.tsx) for a separator or the empty dock.
// Plain Gtk widgets, rebuilt on every open: each row reads its value from `config` and writes through
// `update`. They follow `config` only while mapped. The look is the Bloom kit's: pills, switch rows
// and `bloom-slider`.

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

  const set = commitScale(scale, {
    snap: (v) => sliderValue(key, v),
    show: (v) => val.set_label(sliderText(key, v)),
    commit: (v) => update(patchFor(key, v)),
  })

  sync.push(() => set(config.get()[key]))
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
