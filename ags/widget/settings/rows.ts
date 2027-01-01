import Pango from "gi://Pango"
import { Gtk } from "ags/gtk4"
import { follow } from "../common/bloom"
import { commitScale } from "../common/commitScale"
import type { ListItem, Row } from "./types"
import { clamp } from "../../service/values"

// Rows of the Settings app as plain Gtk widgets. They follow their state only while mapped, so a
// closed window costs nothing. The look is styles/_settings.scss.

const { VERTICAL } = Gtk.Orientation

export function text(s: string, cls: string): Gtk.Label {
  const l = new Gtk.Label({ label: s, xalign: 0, ellipsize: Pango.EllipsizeMode.END })
  l.add_css_class(cls)
  return l
}

/** an outline sign, as in the bar's menus */
export function sign(name: string, cls = "set-i"): Gtk.Label {
  const l = new Gtk.Label({ label: name })
  l.add_css_class(cls)
  return l
}

export function hairline(): Gtk.Widget {
  const line = new Gtk.Box()
  line.add_css_class("set-hr")
  return line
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
  if (row.hint) box.add_css_class("tall")
  box.append(words)
  control.set_valign(Gtk.Align.CENTER)
  box.append(control)
  return box
}

// the whole row toggles
function switchRow(row: Extract<Row, { kind: "switch" }>): Gtk.Widget {
  const knob = new Gtk.Box({ valign: Gtk.Align.CENTER })
  knob.add_css_class("knob")
  const track = new Gtk.Box({ valign: Gtk.Align.CENTER })
  track.add_css_class("set-switch")
  track.append(knob)
  const b = new Gtk.Button({ child: layout(row, track), accessibleRole: Gtk.AccessibleRole.SWITCH })
  b.connect("clicked", () => row.set(!row.value.get()))
  follow(b, row.value, (on) => {
    toggle(track, "on", on)
    b.update_state([Gtk.AccessibleState.CHECKED], [on ? Gtk.AccessibleTristate.TRUE : Gtk.AccessibleTristate.FALSE] as any)
  })
  return b
}

function segmentRow(row: Extract<Row, { kind: "segment" }>): Gtk.Widget {
  const box = new Gtk.Box({ spacing: 2 })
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
  const sync = commitScale(scale, { snap: row.snap, show: (v) => val.set_label(row.text(v)), commit: row.set, live: row.live })
  const box = new Gtk.Box({ spacing: 12 })
  box.append(scale)
  box.append(val)
  follow(box, row.value, sync)
  // label and slider take half the row each, so sliders line up and shrink with the window
  const line = layout(row, box)
  line.set_homogeneous(true)
  return line
}

function stepperRow(row: Extract<Row, { kind: "stepper" }>): Gtk.Widget {
  const box = new Gtk.Box({ spacing: 6 })
  const val = new Gtk.Label()
  val.add_css_class("set-step-value")
  const button = (name: string, tip: string, by: number) => {
    const b = new Gtk.Button({ child: sign(name), tooltipText: tip, valign: Gtk.Align.CENTER })
    b.add_css_class("set-round")
    b.connect("clicked", () => row.set(clamp(row.value.get() + by, row.min, row.max)))
    return b
  }
  const less = button("remove", "Less", -row.step)
  const more = button("add", "More", row.step)
  box.append(less)
  box.append(val)
  box.append(more)
  follow(box, row.value, (v) => {
    val.set_label(row.text(v))
    less.set_sensitive(v > row.min)
    more.set_sensitive(v < row.max)
  })
  return layout(row, box)
}

function infoRow(row: Extract<Row, { kind: "info" }>): Gtk.Widget {
  const l = text("", "set-soft")
  follow(l, row.value, (v) => l.set_label(v))
  return layout(row, l)
}

function goRow(row: Extract<Row, { kind: "go" }>): Gtk.Widget {
  const end = new Gtk.Box({ spacing: 8 })
  if (row.value) {
    const l = text("", "set-soft")
    follow(l, row.value, (v) => l.set_label(v))
    end.append(l)
  }
  end.append(sign("chevron_right"))
  const b = new Gtk.Button({ child: layout(row, end) })
  b.connect("clicked", row.onClick)
  return b
}

// one line of a list; `update` changes it in place, so a rescan never takes a half-typed password
function listItem(first: ListItem) {
  let item = first
  const glyph = sign("")
  const name = text("", "set-label")
  name.set_hexpand(true)
  const end = text("", "set-soft")
  const sub = text("", "set-soft")
  const mark = sign("") // in use, or locked; no room is kept for it, so the ends line up with the switches
  const line = new Gtk.Box({ spacing: 8 })
  for (const w of [glyph, name, end, sub, mark]) line.append(w)
  const b = new Gtk.Button({ child: line })
  b.add_css_class("set-row")

  const field = new Gtk.Entry({ visibility: false, visible: false })
  field.add_css_class("set-field")
  const closeField = () => {
    field.set_text("")
    field.set_visible(false)
  }
  field.connect("activate", () => {
    const typed = field.get_text()
    closeField()
    if (typed) item.ask?.submit(typed)
  })
  b.connect("clicked", () => {
    if (!item.ask) return item.onClick()
    if (field.visible) return closeField()
    field.set_visible(true)
    field.grab_focus()
  })
  const root = new Gtk.Box({ orientation: VERTICAL })
  root.append(b)
  root.append(field)
  root.connect("unmap", closeField)

  const update = (next: ListItem) => {
    item = next
    glyph.set_visible(!!item.icon)
    glyph.set_label(item.icon ?? "")
    name.set_label(item.label)
    sub.set_visible(!!item.sub)
    sub.set_label(item.sub ?? "")
    end.set_visible(!!item.end)
    end.set_label(item.end ?? "")
    mark.set_visible(item.on || !!item.ask)
    mark.set_label(item.on ? "check" : "lock")
    if (item.ask) field.set_placeholder_text(item.ask.placeholder)
    else if (field.visible) closeField()
  }
  update(first)
  return { root, update }
}

function listRow(row: Extract<Row, { kind: "list" }>, heading: boolean): Gtk.Widget {
  const box = new Gtk.Box({ orientation: VERTICAL })
  if (heading) box.append(text(row.label, "set-head"))
  const none = text("", "set-soft")
  none.add_css_class("set-row")
  follow(none, row.empty, (s) => none.set_label(s))
  box.append(none)
  const lines = new Map<string, ReturnType<typeof listItem>>()
  follow(box, row.items, (items) => {
    none.set_visible(!items.length)
    const ids = new Set(items.map((i) => i.id))
    for (const [id, line] of lines) {
      if (ids.has(id)) continue
      box.remove(line.root)
      lines.delete(id)
    }
    let before: Gtk.Widget = none
    for (const item of items) {
      let line = lines.get(item.id)
      if (line) line.update(item)
      else {
        line = listItem(item)
        lines.set(item.id, line)
        box.append(line.root)
      }
      if (line.root.get_prev_sibling() !== before) box.reorder_child_after(line.root, before)
      before = line.root
    }
  })
  return box
}

function draw(row: Row, heading: boolean): Gtk.Widget {
  switch (row.kind) {
    case "switch": return switchRow(row)
    case "segment": return segmentRow(row)
    case "slider": return sliderRow(row)
    case "stepper": return stepperRow(row)
    case "info": return infoRow(row)
    case "go": return goRow(row)
    case "list": return listRow(row, heading)
  }
}

function buildRow(row: Row, heading: boolean): Gtk.Widget {
  const w = draw(row, heading)
  if (row.kind !== "list") w.add_css_class("set-row") // a list's lines are rows themselves
  if (row.needs) follow(w, row.needs, (on) => w.set_sensitive(on))
  return w
}

/** rows in a block; `headings`: whether its lists say their name */
export function buildGroup(rows: Row[], headings = true): Gtk.Widget {
  const box = new Gtk.Box({ orientation: VERTICAL })
  box.add_css_class("set-group")
  for (const r of rows) {
    const w = buildRow(r, headings)
    box.append(w)
    // followed by the group: a hidden row never maps, so it couldn't follow anything itself
    if (r.visible)
      follow(box, r.visible, (on) => {
        w.set_visible(on)
        toggle(box, "empty", rows.every((x) => x.visible?.get() === false))
      })
  }
  return box
}
