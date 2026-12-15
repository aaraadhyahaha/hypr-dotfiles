import { Gtk } from "ags/gtk4"
import { Accessor } from "ags"
import Pango from "gi://Pango"
import Icon from "../../common/Icon"
import { glassAvailable } from "../glass/lib"
import Switch from "./Switch"
import type { Tone } from "../../common/bloom"

// building blocks of the Wi-Fi / Bluetooth / Audio panels (styles in _panels.scss)

const cls = (base: string, on?: Accessor<boolean>) =>
  on ? on.as((o) => (o ? `${base} selected` : base)) : base

// 340px Bloom panel; the wash header holds the title, a sub line and the switch
export function Panel({ tone, title, sub, on, onToggle, children }: {
  tone: Tone
  title: string
  sub?: Accessor<string>
  on?: Accessor<boolean>
  onToggle?: () => void
  children?: JSX.Element | JSX.Element[]
}) {
  const toggle = on && onToggle
  return (
    <box
      class={`bloom large pnl tone-${tone}`}
      orientation={Gtk.Orientation.VERTICAL}
      spacing={6}
      widthRequest={340}
    >
      <box class="pnl-head">
        {toggle && <box widthRequest={36} />}
        <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
          <label class="bloom-title" label={title} />
          {sub && (
            <label class="bloom-sub" maxWidthChars={28} ellipsize={Pango.EllipsizeMode.END} label={sub} />
          )}
        </box>
        {toggle && <Switch on={on} onToggle={onToggle} />}
      </box>
      {children}
    </box>
  )
}

// icon · title / sub · trailing, in the kit's row look; selected = filled tone
export function Row({ icon, title, sub, end, selected, onClick }: {
  icon: string | Accessor<string>
  title: string | Accessor<string>
  sub?: string | Accessor<string>
  end?: JSX.Element
  selected?: Accessor<boolean>
  onClick?: () => void
}) {
  return (
    <button class={cls("bloom-row two-line glass-keep", selected)} onClicked={() => onClick?.()}>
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

// trailing check of a connected row, on glass only: the highlight alone is too faint there
// (and the solid panel already fills the row)
export const Check = ({ on }: { on: Accessor<boolean> }) =>
  glassAvailable() ? (
    <box visible={on}>
      <Icon name="check" class="pnl-row-check" />
    </box>
  ) : (
    <box visible={false} />
  )

export const Section = ({ label }: { label: string }) => (
  <label class="pnl-section bloom-sub bloom-bare" xalign={0} label={label} />
)

export const Sep = () => <box class="pnl-sep" />

// a scrolling list that grows to its content, up to `max` px
export function List({ max = 320, children }: { max?: number; children?: JSX.Element | JSX.Element[] }) {
  return (
    <Gtk.ScrolledWindow
      hscrollbarPolicy={Gtk.PolicyType.NEVER}
      propagateNaturalHeight
      maxContentHeight={max}
    >
      <box orientation={Gtk.Orientation.VERTICAL} spacing={2}>
        {children}
      </box>
    </Gtk.ScrolledWindow>
  )
}
