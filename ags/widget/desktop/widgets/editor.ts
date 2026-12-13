import { Gtk } from "ags/gtk4"
import { bloomPopover } from "../../common/bloom"
import { box, label } from "./common"

// "Edit Widget…": a popover beside the widget with its fields. Changes apply as you type;
// Done (or clicking away) closes it.

export function editorPopover(anchor: Gtk.Widget, title: string, fields: Gtk.Widget[]) {
  const pop = new Gtk.Popover({ hasArrow: false, position: Gtk.PositionType.RIGHT })
  pop.add_css_class("bloom-pop")
  pop.set_parent(anchor)
  const done = new Gtk.Button({ label: "Done", halign: Gtk.Align.END })
  done.add_css_class("bloom-cta")
  done.connect("clicked", () => pop.popdown())
  const panel = box("dw-editor", true, 10, [label(title, "bloom-title"), ...fields, done])
  panel.add_css_class("bloom")
  panel.widthRequest = 260
  bloomPopover(pop, panel, "left")
  // an editor is built per open; it goes away with its popover
  pop.connect("closed", () => queueMicrotask(() => pop.unparent()))
  pop.popup()
  return pop
}

export function field(name: string, value: string, onChange: (v: string) => void, placeholder = "") {
  const entry = new Gtk.Entry({ text: value, placeholderText: placeholder, hexpand: true })
  entry.add_css_class("dw-field")
  entry.connect("changed", () => onChange(entry.text))
  return box("dw-field-row", true, 4, [label(name, "dw-field-name bloom-bare"), entry])
}
