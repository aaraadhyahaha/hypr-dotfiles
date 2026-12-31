import { Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import { isoDay, monthGrid } from "../dates"
import { box, head, label, onNewDay } from "./common"
import type { WidgetProps } from "./types"

// S: today as a date tile. L: the month, Monday first, today in a disc of the ink.

const WEEKDAYS = ["M", "T", "W", "T", "F", "S", "S"]

function Tile() {
  const fmt = (f: string) => GLib.DateTime.new_now_local().format(f) ?? ""
  const top = head("")
  const day = label("", "dw-big xl", { vexpand: true, valign: Gtk.Align.END })
  const month = label("", "dw-sub")
  const sync = () => {
    top.title.label = fmt("%A")
    day.label = fmt("%-d")
    month.label = fmt("%B")
  }
  sync()
  onNewDay(sync)
  return box("", true, 0, [...top.parts, box("dw-body", true, 0, [day, month], { vexpand: true })], { hexpand: true, vexpand: true })
}

function Month() {
  const year = label("", "mb-reading")
  const top = head("", [year])
  const grid = new Gtk.Grid({ columnHomogeneous: true, rowHomogeneous: true, hexpand: true, vexpand: true })
  grid.add_css_class("dw-body")

  const render = () => {
    let c
    while ((c = grid.get_first_child())) grid.remove(c)
    const now = new Date()
    const today = isoDay(now)
    const dt = GLib.DateTime.new_now_local()
    top.title.label = dt.format("%B") ?? ""
    year.label = dt.format("%Y") ?? ""
    WEEKDAYS.forEach((d, i) => grid.attach(label(d, "dw-cal-weekday", { xalign: 0.5 }), i, 0, 1, 1))
    monthGrid(now.getFullYear(), now.getMonth() + 1).forEach((cell, i) => {
      const l = label(String(cell.day), "dw-cal-cell", { xalign: 0.5, halign: Gtk.Align.CENTER, valign: Gtk.Align.CENTER })
      if (!cell.inMonth) l.add_css_class("out")
      if (cell.iso === today) l.add_css_class("today")
      if (i % 7 >= 5) l.add_css_class("weekend")
      grid.attach(l, i % 7, 1 + Math.floor(i / 7), 1, 1)
    })
  }
  render()
  onNewDay(render)
  return box("", true, 0, [...top.parts, grid], { hexpand: true, vexpand: true })
}

export default function Calendar(p: WidgetProps) {
  return p.size === "s" ? Tile() : Month()
}
