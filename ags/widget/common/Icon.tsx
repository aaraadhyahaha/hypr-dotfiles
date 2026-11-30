import { type Accessor } from "ags"
import { Gtk } from "ags/gtk4"

// Inlay Symbols, drawn from the font by ligature: `name` is the symbol's Material Symbols
// name ("wifi", "battery_5_bar"). `fill` switches to the solid variant. A new name needs
// a drawing in ~/Projects/inlay-icons/symbols.py, or it renders as nothing.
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
