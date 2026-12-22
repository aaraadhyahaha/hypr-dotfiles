import { Gtk } from "ags/gtk4"
import { Accessor } from "ags"
import Pango from "gi://Pango"
import GLib from "gi://GLib"
import Icon from "../../common/Icon"
import { glassAvailable } from "../glass/lib"
import Switch from "./Switch"
import { setPage } from "./cc"
import type { Tone } from "../../common/bloom"

// building blocks of the Wi-Fi / Bluetooth / Audio / Power panels (styles in _panels.scss)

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
        <button class="pnl-back glass-solid" valign={Gtk.Align.CENTER} tooltipText="Back" onClicked={() => setPage("cc")}>
          <Icon name="chevron_left" />
        </button>
        <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER} hexpand>
          <label class="bloom-title" label={title} />
          {sub && (
            <label class="bloom-sub" maxWidthChars={28} ellipsize={Pango.EllipsizeMode.END} label={sub} />
          )}
        </box>
        {toggle ? <Switch on={on} onToggle={onToggle} /> : <box widthRequest={36} />}
      </box>
      {children}
    </box>
  )
}

// icon · title / sub · trailing, in the kit's row look; selected = filled tone
export function Row({ icon, title, sub, end, selected, armed, onClick }: {
  icon: string | Accessor<string>
  title: string | Accessor<string>
  sub?: string | Accessor<string>
  end?: JSX.Element
  selected?: Accessor<boolean>
  armed?: Accessor<boolean> // waiting for its second press
  onClick?: () => void
}) {
  return (
    <button class={armed ? armed.as((a) => `bloom-row two-line${a ? " selected armed" : ""}`) : cls("bloom-row two-line glass-keep", selected)} onClicked={() => onClick?.()}>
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

// a scrolling list that grows to its content, up to `max` px. Rows are never cut through their
// text: the height is trimmed to a whole number of rows and scrolling settles on a row edge.
export function List({ max = 320, children }: { max?: number; children?: JSX.Element | JSX.Element[] }) {
  const GAP = 2
  const setup = (sw: Gtk.ScrolledWindow) => {
    const adj = sw.vadjustment
    const box = sw.get_child() as Gtk.Viewport
    const inner = () => box.get_child() as Gtk.Widget | null
    const tops = () => {
      const out: number[] = []
      for (let c = inner()?.get_first_child(); c; c = c.get_next_sibling())
        if (c.get_visible()) out.push(c.get_allocation().y)
      return out
    }
    let last = 0
    let busy = false
    let timer = 0
    adj.connect("changed", () => {
      const first = inner()?.get_first_child()
      const h = first?.get_height() ?? 0
      if (h <= 0) return
      const fit = Math.max(1, Math.floor((max + GAP) / (h + GAP))) * (h + GAP) - GAP
      if (sw.maxContentHeight !== fit) sw.maxContentHeight = fit
    })
    adj.connect("value-changed", () => {
      if (busy) return
      const dir = adj.value - last
      last = adj.value
      if (timer) GLib.source_remove(timer)
      // settle delay: wait for the scroll to stop before snapping (not a motion duration)
      timer = GLib.timeout_add(GLib.PRIORITY_DEFAULT, 90, () => {
        timer = 0
        const end = adj.upper - adj.pageSize
        const v = adj.value
        if (v <= 0.5 || v >= end - 0.5) return GLib.SOURCE_REMOVE
        const t = tops()
        const target = dir >= 0 ? t.find((y) => y >= v - 0.5) : [...t].reverse().find((y) => y <= v + 0.5)
        if (target === undefined || Math.abs(target - v) < 0.5) return GLib.SOURCE_REMOVE
        busy = true
        adj.value = Math.min(target, end)
        last = adj.value
        busy = false
        return GLib.SOURCE_REMOVE
      })
    })
  }
  return (
    <Gtk.ScrolledWindow
      $={setup}
      hscrollbarPolicy={Gtk.PolicyType.NEVER}
      propagateNaturalHeight
      maxContentHeight={max}
    >
      <box orientation={Gtk.Orientation.VERTICAL} spacing={GAP}>
        {children}
      </box>
    </Gtk.ScrolledWindow>
  )
}
