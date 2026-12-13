import { Gtk } from "ags/gtk4"
import { onCleanup } from "ags"
import { open, grayOn, checkGray, toggleGray } from "./cc"
import { themeMode, setTheme } from "./theme"
import Icon from "../../common/Icon"

function Segment({ mode, icon, label }: { mode: "dark" | "light"; icon: string; label: string }) {
  // anything but "light" counts as dark, as theme-apply.sh does
  const on = themeMode.as((m) => (m === "light") === (mode === "light"))
  const tone = `cc-seg ${mode === "dark" ? "tone-blue" : "tone-amber"}`
  return (
    <button class={on.as((o) => (o ? `${tone} on` : tone))} onClicked={() => setTheme(mode)}>
      <box halign={Gtk.Align.CENTER} spacing={8}>
        <Icon name={icon} fill />
        <label label={label} />
      </box>
    </button>
  )
}

export default function ThemeMode() {
  // grayscale rides in this row (an independent toggle, not a third mode) so the CC stays its height;
  // re-read on open since a Hyprland config reload clears the shader
  onCleanup(open.subscribe(() => open.get() && checkGray()))
  return (
    <box class="cc-mode" spacing={6}>
      <box homogeneous hexpand spacing={6}>
        <Segment mode="dark" icon="dark_mode" label="Dark" />
        <Segment mode="light" icon="light_mode" label="Light" />
      </box>
      <button
        class={grayOn.as((o) => (o ? "cc-seg cc-seg-icon tone-slate on" : "cc-seg cc-seg-icon tone-slate"))}
        tooltipText="Grayscale"
        valign={Gtk.Align.CENTER}
        onClicked={toggleGray}
      >
        <Icon name="filter_b_and_w" fill />
      </button>
    </box>
  )
}
