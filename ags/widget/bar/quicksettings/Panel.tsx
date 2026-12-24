import { Gtk } from "ags/gtk4"
import { Accessor } from "ags"
import Pango from "gi://Pango"
import Icon from "../../common/Icon"
import { togglePage } from "./cc"
import type { Tone } from "../../common/bloom"

// building blocks of the power page (styles in _panels.scss)

// 340px panel; the header holds the way back and the title
export function Panel({ tone, title, children }: { tone: Tone; title: string; children?: JSX.Element | JSX.Element[] }) {
  return (
    <box class={`bloom large pnl tone-${tone}`} orientation={Gtk.Orientation.VERTICAL} spacing={6} widthRequest={340}>
      <box class="pnl-head">
        <button class="pnl-back" valign={Gtk.Align.CENTER} tooltipText="Back" onClicked={() => togglePage("cc")}>
          <Icon name="chevron_left" />
        </button>
        <label class="bloom-title" hexpand label={title} />
        <box widthRequest={36} />
      </box>
      {children}
    </box>
  )
}

// icon · title / sub · trailing, in the kit's row look; selected = filled tone
export function Row({ icon, title, sub, end, armed, onClick }: {
  icon: string | Accessor<string>
  title: string | Accessor<string>
  sub?: string | Accessor<string>
  end?: JSX.Element
  armed?: Accessor<boolean> // waiting for its second press
  onClick?: () => void
}) {
  return (
    <button class={armed ? armed.as((a) => `bloom-row two-line${a ? " selected armed" : ""}`) : "bloom-row two-line"} onClicked={() => onClick?.()}>
      <box spacing={8}>
        <box class="bloom-row-main" spacing={11} hexpand>
          <Icon name={icon} fill />
          <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
            <label
              class="bloom-row-text"
              xalign={0}
              maxWidthChars={24}
              ellipsize={Pango.EllipsizeMode.END}
              label={title}
            />
            {sub !== undefined && <label class="bloom-sub" xalign={0} label={sub} />}
          </box>
        </box>
        {end}
      </box>
    </button>
  )
}
