import { Gtk } from "ags/gtk4"
import { createComputed, createState, onCleanup } from "ags"
import GLib from "gi://GLib"
import Pango from "gi://Pango"
import { countdownWords, daysUntil, progressBetween } from "../dates"
import { Ring, box, label, onNewDay } from "./common"
import { editorPopover, field } from "./editor"
import type { Config, WidgetProps } from "./types"

// Vision: days until a date that matters, the ring filling as it gets closer.

const str = (v: unknown) => (typeof v === "string" ? v : "")

function prettyDate(iso: string, format: string) {
  const m = iso.match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ""
  const d = GLib.DateTime.new_local(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, 0)
  return d?.format(format) ?? ""
}

export default function Countdown(p: WidgetProps) {
  // bumps at midnight so "days to go" and the ring move on
  const [day, setDay] = createState(0)
  onNewDay(() => setDay(day.get() + 1))
  const state = (c: Config) => {
    const target = str(c.date)
    return { target, days: daysUntil(target), frac: progressBetween(str(c.created), target) }
  }
  const now = createComputed(() => {
    day()
    return state(p.config())
  })

  const small = p.size === "s"
  const big = label("", "dw-big")
  const when = label("", "dw-sub")
  const ring = Ring({ size: small ? 30 : 86, width: small ? 5 : 11, frac: now.as((s) => s.frac) })
  const title = label("", small ? "dw-count-title-s" : "dw-head", {
    hexpand: true,
    wrap: small,
    lines: small ? 2 : 1,
    ellipsize: Pango.EllipsizeMode.END,
    valign: Gtk.Align.START,
  })

  const sync = () => {
    const s = now.get()
    const [number, unit] = countdownWords(s.days)
    big.label = number
    if (s.days === 0) big.add_css_class("word")
    else big.remove_css_class("word")
    title.label = str(p.config.get().title) || "Untitled"
    when.label = [unit, prettyDate(s.target, small ? "%-d %b" : "%a %-d %B")].filter(Boolean).join(" · ")
  }
  onCleanup(now.subscribe(sync))
  sync()

  const reading = box("", true, 4, [big, when], { hexpand: true, vexpand: true, valign: Gtk.Align.END })
  if (small) {
    ring.valign = Gtk.Align.START
    return box("", true, 4, [box("", false, 6, [title, ring]), reading], { hexpand: true, vexpand: true })
  }
  ring.valign = Gtk.Align.END
  return box("", true, 0, [title, box("", false, 12, [reading, ring], { vexpand: true })], { hexpand: true, vexpand: true })
}

export function editCountdown(anchor: Gtk.Widget, config: Config, set: (c: Config) => void) {
  const cal = new Gtk.Calendar()
  cal.add_css_class("dw-editor-cal")
  const m = str(config.date).match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (m) cal.select_day(GLib.DateTime.new_local(Number(m[1]), Number(m[2]), Number(m[3]), 0, 0, 0)!)
  cal.connect("day-selected", () => set({ date: cal.get_date().format("%Y-%m-%d") ?? "" }))
  return editorPopover(anchor, "Countdown", [
    field("Counting down to", str(config.title), (v) => set({ title: v }), "Graduation, a trip, a launch…"),
    box("dw-field-row", true, 4, [label("Date", "dw-field-name bloom-bare"), cal]),
  ])
}
