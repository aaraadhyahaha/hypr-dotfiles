import { Gtk } from "ags/gtk4"
import { closeEditor, openEditor } from "../menu"
import { box, label } from "./common"

// "Edit Widget…": a popover beside the widget with its fields. Changes apply as you type;
// Done (or clicking away) closes it.

export function editorPopover(anchor: Gtk.Widget, title: string, fields: Gtk.Widget[]) {
  const done = new Gtk.Button({ label: "Done", halign: Gtk.Align.END })
  done.add_css_class("bloom-cta")
  done.add_css_class("glass-solid")
  done.connect("clicked", closeEditor)
  openEditor(anchor, [label(title, "bloom-title"), ...fields, done])
}

export function field(name: string, value: string, onChange: (v: string) => void, placeholder = "") {
  const entry = new Gtk.Entry({ text: value, placeholderText: placeholder, hexpand: true })
  entry.add_css_class("dw-field")
  entry.connect("changed", () => onChange(entry.text))
  return box("dw-field-row", true, 4, [label(name, "dw-field-name bloom-bare"), entry])
}
