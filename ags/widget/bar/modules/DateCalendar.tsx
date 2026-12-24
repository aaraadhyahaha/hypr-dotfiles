import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { PanelButton } from "../status/panelParts"
import { cells as span } from "../../common/modules"
import { CELL } from "../quicksettings/cc"
import { isoDay, monthGrid } from "../../desktop/dates"

const DAY_NAMES = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"]

// The month beside the notifications, Monday first; its name goes back to today. Always six weeks, so flipping
// months never resizes the panel. `reset` (on open) jumps back to today.
export default function DateCalendar({ onReady }: { onReady: (api: { reset: () => void }) => void }) {
  const now = () => GLib.DateTime.new_now_local()
  let year = 0
  let month = 0 // 1-12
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
}
