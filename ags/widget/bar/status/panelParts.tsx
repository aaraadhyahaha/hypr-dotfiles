import { Gtk } from "ags/gtk4"
import type { Accessor } from "ags"

// Rows for the panels of the menu bar (status/panel.tsx), drawn with the menus' own classes (_barmenu.scss) so
// a panel reads as one more menu. A panel handles its own pointer, so these are buttons, unlike the engine's rows.

const Sign = ({ name, class: cls = "" }: { name: string; class?: string }) => (
  <label class={`mb-i ${cls}`.trim()} label={name} />
)

export const Hairline = () => <box class="mb-hr" />

export const Head = ({ text, note }: { text: string; note?: Accessor<string> }) => (
  <box class="mb-head">
    <label xalign={0} hexpand label={text} />
    {note ? <label class="mb-reading" label={note} /> : <box visible={false} />}
  </box>
)

/** `on`: a check at the row's end while it is on. `toggle`: a switch there, for a setting */
export const PanelRow = ({ icon, text, on, toggle, sensitive = true, onClick }: {
  icon: string
  text: string
  on?: Accessor<boolean>
  toggle?: Accessor<boolean>
  sensitive?: boolean | Accessor<boolean>
  onClick: () => void
}) => (
  <button class="mb-row" sensitive={sensitive} onClicked={onClick}>
    <box>
      <Sign name={icon} class="mb-lead" />
      <label xalign={0} hexpand label={text} />
      {toggle ? (
        <box class={toggle.as((t) => (t ? "mb-switch on" : "mb-switch"))} valign={Gtk.Align.CENTER}>
          <box class="mb-knob" valign={Gtk.Align.CENTER} />
        </box>
      ) : on ? (
        <box class="mb-tail" visible={on}>
          <Sign name="check" />
        </box>
      ) : (
        <box visible={false} />
      )}
    </box>
  </button>
)

/** a small round-cornered button in a head */
export const PanelButton = ({ icon, label, onClick }: { icon: string; label: string; onClick: () => void }) => (
  <button class="mb-btn" valign={Gtk.Align.CENTER} tooltipText={label} onClicked={onClick}>
    <Sign name={icon} />
  </button>
)
