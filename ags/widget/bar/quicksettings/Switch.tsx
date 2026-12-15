import { Gtk } from "ags/gtk4"
import { Accessor } from "ags"

// 36×22 pill switch, shared by the Control Center panels; glass-solid: on glass it keeps its own
// CSS fill (_panels.scss) and gets no highlight
export default function Switch({ on, onToggle }: { on: Accessor<boolean>; onToggle: () => void }) {
  return (
    <button
      class={on.as((o) => (o ? "switch glass-solid on" : "switch glass-solid"))}
      valign={Gtk.Align.CENTER}
      onClicked={onToggle}
    >
      <box class="knob" halign={on.as((o) => (o ? Gtk.Align.END : Gtk.Align.START))} />
    </button>
  )
}
