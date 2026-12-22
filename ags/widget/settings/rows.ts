import Pango from "gi://Pango"
import { Gtk } from "ags/gtk4"
import { follow } from "../common/bloom"
import { commitScale } from "../common/commitScale"
import type { Row } from "./pages"

// Rows of the Settings app as plain Gtk widgets. They follow their state only while mapped, so a
// closed window costs nothing. The look is styles/_settings.scss.

const { VERTICAL } = Gtk.Orientation

export function text(s: string, cls: string): Gtk.Label {
  const l = new Gtk.Label({ label: s, xalign: 0, ellipsize: Pango.EllipsizeMode.END })
  l.add_css_class(cls)
  return l
}

const toggle = (w: Gtk.Widget, cls: string, on: boolean) => (on ? w.add_css_class(cls) : w.remove_css_class(cls))

// label over an optional hint · the control at the end
function layout(row: Row, control: Gtk.Widget): Gtk.Box {
  const words = new Gtk.Box({ orientation: VERTICAL, valign: Gtk.Align.CENTER, hexpand: true })
  words.append(text(row.label, "set-label"))
  if (row.hint) {
    const hint = text(row.hint, "set-hint")
    hint.set_ellipsize(Pango.EllipsizeMode.NONE)
    hint.set_wrap(true)
    words.append(hint)
  }
  const box = new Gtk.Box({ spacing: 16 })
  box.append(words)
  control.set_valign(Gtk.Align.CENTER)
  box.append(control)
  return box
}

// the whole row toggles
function switchRow(row: Extract<Row, { kind: "switch" }>): Gtk.Widget {
  // the knob only moves by halign if it expands; the explicit false stops that reaching the row
  const knob = new Gtk.Box({ halign: Gtk.Align.START, hexpand: true })
  knob.add_css_class("knob")
  const track = new Gtk.Box({ hexpand: false })
  track.add_css_class("set-switch")
  track.append(knob)
  const b = new Gtk.Button({ child: layout(row, track), accessibleRole: Gtk.AccessibleRole.SWITCH })
  b.connect("clicked", () => row.set(!row.value.get()))
  follow(b, row.value, (on) => {
    toggle(track, "on", on)
    knob.set_halign(on ? Gtk.Align.END : Gtk.Align.START)
    b.update_state([Gtk.AccessibleState.CHECKED], [on ? Gtk.AccessibleTristate.TRUE : Gtk.AccessibleTristate.FALSE] as any)
  })
  return b
}

function segmentRow(row: Extract<Row, { kind: "segment" }>): Gtk.Widget {
  const box = new Gtk.Box()
  box.add_css_class("set-segments")
  const buttons = row.choices.map((c) => {
    const b = new Gtk.Button({ label: c.text })
    b.connect("clicked", () => row.set(c.value))
    box.append(b)
    return b
  })
  follow(box, row.value, (v) => buttons.forEach((b, i) => toggle(b, "on", row.choices[i].value === v)))
  return layout(row, box)
}

function sliderRow(row: Extract<Row, { kind: "slider" }>): Gtk.Widget {
  const scale = new Gtk.Scale({ hexpand: true, drawValue: false })
  scale.set_range(row.min, row.max)
  scale.set_increments(row.step, row.step * 4)
  const val = new Gtk.Label({ xalign: 1 })
  val.add_css_class("set-value")
  const sync = commitScale(scale, { snap: row.snap, show: (v) => val.set_label(row.text(v)), commit: row.set })
  const box = new Gtk.Box({ spacing: 14 })
  box.append(scale)
  box.append(val)
  follow(box, row.value, sync)
  // label and slider take half the row each, so sliders line up and shrink with the window
  const line = layout(row, box)
  line.set_homogeneous(true)
  return line
}

export function buildRow(row: Row): Gtk.Widget {
  const w = row.kind === "switch" ? switchRow(row) : row.kind === "segment" ? segmentRow(row) : sliderRow(row)
  w.add_css_class("set-row")
  if (row.needs) follow(w, row.needs, (on) => w.set_sensitive(on))
  return w
}

export function buildGroup(rows: Row[]): Gtk.Widget {
  const box = new Gtk.Box({ orientation: VERTICAL })
  box.add_css_class("set-group")
  rows.forEach((r) => box.append(buildRow(r)))
  return box
}
