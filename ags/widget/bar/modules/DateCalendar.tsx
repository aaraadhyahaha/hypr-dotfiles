import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import Icon from "../../common/Icon"
import { PanelButton } from "../status/panelParts"
import { cells as span } from "../../common/modules"
import { CELL, GAP } from "../quicksettings/cc"
import { isoDay, monthGrid } from "../../desktop/dates"

const DAY_NAMES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]

// Date menu calendar, two glass modules: a capsule for today (click: back to this month) and a card
// with the month, Monday first. Always six weeks, so flipping months never resizes the popover.
// `reset` (on open) jumps back to today. `flat`: on the menu bar's own card, only the month; its name goes back to today.
export default function DateCalendar({ flat = false, onReady }: { flat?: boolean; onReady: (api: { reset: () => void }) => void }) {
  const now = () => GLib.DateTime.new_now_local()
  let year = 0
  let month = 0 // 1-12
  let weekday: Gtk.Label | undefined
  let daynum: Gtk.Label | undefined
  let date: Gtk.Label | undefined
  let title: Gtk.Label
  let grid: Gtk.Grid
  let days: Gtk.Widget[] = []

  const render = () => {
    const today = isoDay(new Date())
    const shown = GLib.DateTime.new_local(year, month, 1, 0, 0, 0)
    title.label = (year === now().get_year() ? shown.format("%B") : shown.format("%B %Y")) ?? ""

    days.forEach((w) => grid.remove(w))
    days = []
    monthGrid(year, month).forEach((d, i) => {
      const cls = ["cal-day"]
      if (!d.inMonth) cls.push("other")
      if (d.iso === today) cls.push("today")
      const cell = new Gtk.Box({ heightRequest: 32, halign: Gtk.Align.CENTER })
      cell.append(
        new Gtk.Label({ label: String(d.day), cssClasses: cls, valign: Gtk.Align.CENTER }),
      )
      grid.attach(cell, i % 7, 1 + Math.floor(i / 7), 1, 1)
      days.push(cell)
    })
  }

  const step = (delta: number) => {
    month += delta
    if (month < 1) [month, year] = [12, year - 1]
    if (month > 12) [month, year] = [1, year + 1]
    render()
  }

  const reset = () => {
    const t = now()
    year = t.get_year()
    month = t.get_month()
    if (weekday) weekday.label = t.format("%A") ?? ""
    if (daynum) daynum.label = t.format("%-d") ?? ""
    if (date) date.label = t.format("%B %Y") ?? ""
    render()
  }

  const monthGridView = () => (
    <Gtk.Grid
      class="cal-grid"
      columnHomogeneous
      rowSpacing={2}
      $={(self) => {
        grid = self
        DAY_NAMES.forEach((d, i) =>
          self.attach(new Gtk.Label({ label: d, cssClasses: ["cal-dayname", "cc-sub"] }), i, 0, 1, 1),
        )
        // scrolling over the month flips it, like the chevrons
        const scroll = new Gtk.EventControllerScroll({
          flags: Gtk.EventControllerScrollFlags.VERTICAL | Gtk.EventControllerScrollFlags.DISCRETE,
        })
        scroll.connect("scroll", (_, _dx, dy) => {
          step(dy > 0 ? 1 : -1)
          return true
        })
        self.add_controller(scroll)
      }}
    />
  )

  if (flat)
    return (
      <box
        class="mb-cal"
        orientation={Gtk.Orientation.VERTICAL}
        widthRequest={span(4) - CELL}
        $={() => {
          reset()
          onReady({ reset })
        }}
      >
        <box class="mb-head">
          <button class="mb-name" tooltipText="Back to Today" onClicked={reset}>
            <label xalign={0} $={(self) => (title = self)} />
          </button>
          <box hexpand />
          <PanelButton icon="chevron_left" label="Previous Month" onClick={() => step(-1)} />
          <PanelButton icon="chevron_right" label="Next Month" onClick={() => step(1)} />
        </box>
        {monthGridView()}
      </box>
    )

  return (
    <box
      orientation={Gtk.Orientation.VERTICAL}
      spacing={GAP}
      $={() => {
        reset()
        onReady({ reset })
      }}
    >
      <box class="cc-mod cc-capsule" widthRequest={span(4)} heightRequest={CELL}>
        <box class="cal-lead" valign={Gtk.Align.CENTER}>
          <label class="cc-disc cal-disc" $={(self) => (daynum = self)} />
        </box>
        <button class="cc-capsule-text" hexpand tooltipText="Back to Today" onClicked={reset}>
          <box orientation={Gtk.Orientation.VERTICAL} valign={Gtk.Align.CENTER}>
            <label class="cc-title" xalign={0} $={(self) => (weekday = self)} />
            <label class="cc-sub" xalign={0} $={(self) => (date = self)} />
          </box>
        </button>
      </box>
      <box class="cc-mod cc-card cal-card" orientation={Gtk.Orientation.VERTICAL} widthRequest={span(4)} spacing={6}>
        <box spacing={8}>
          <label class="cc-title" hexpand xalign={0} $={(self) => (title = self)} />
          <button class="cc-fill glass-solid" tooltipText="Previous Month" onClicked={() => step(-1)}>
            <Icon name="chevron_left" />
          </button>
          <button class="cc-fill glass-solid" tooltipText="Next Month" onClicked={() => step(1)}>
            <Icon name="chevron_right" />
          </button>
        </box>
        {monthGridView()}
      </box>
    </box>
  )
}
