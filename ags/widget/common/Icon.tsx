import { type Accessor } from "ags"
import { Gtk } from "ags/gtk4"

// Pane Symbols, drawn from the font by ligature: `name` is the symbol's Material Symbols
// name ("wifi", "battery_5_bar"). `fill` asks for the solid variant (Pane is always solid). A new name needs
// a drawing in ~/Projects/pane-icons/symbols.py, or it renders as nothing.
export default function Icon({
  name,
  fill = false,
  class: cls = "",
  halign,
}: {
  name: string | Accessor<string>
  fill?: boolean
  class?: string
  halign?: Gtk.Align
}) {
  return <label class={`icon${fill ? " fill" : ""} ${cls}`.trim()} halign={halign} label={name} />
}
