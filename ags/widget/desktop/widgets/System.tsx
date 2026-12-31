import { Gtk } from "ags/gtk4"
import { Accessor, onCleanup } from "ags"
import { cpu, ram, disk, temp } from "../../../service/system"
import { Ring, box, head, label } from "./common"
import type { WidgetProps } from "./types"

// CPU, memory, disk and temperature. S: four small rings. M: a row of larger ones.
// Readings run only while the desktop can be seen (`live`): the polls stop behind windows.

const pct = (v: number) => `${Math.round(v * 100)}%`
const deg = (v: number) => `${Math.round(v * 100)}°`

// a reading that only follows its source while the desktop is visible, so the poll stops
// behind windows (a poll runs only while something subscribes)
function whileLive(source: Accessor<number>, live: Accessor<boolean>) {
  let value = source.get()
  const subs = new Set<() => void>()
  let unsub: (() => void) | null = null
  const push = () => {
    value = source.get()
    for (const cb of subs) cb()
  }
  const sync = () => {
    if (live.get() && !unsub) {
      unsub = source.subscribe(push)
      push()
    } else if (!live.get() && unsub) {
      unsub()
      unsub = null
    }
  }
  onCleanup(live.subscribe(sync))
  onCleanup(() => unsub?.())
  sync()
  return new Accessor(
    () => value,
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
  )
}

// a ring around its reading; the name goes inside it (S) or under it (M). Past `hot` it warns.
function Gauge(small: boolean, name: string, source: Accessor<number>, fmt: (v: number) => string, hot: number) {
  const val = label(source.as(fmt), "dw-sys-val", { xalign: 0.5 })
  const caption = label(name, "dw-sys-name", { xalign: 0.5 })
  const ring = Ring({
    size: small ? 54 : 56,
    width: 5,
    frac: source,
    center: small ? [val, caption] : [val],
  })
  const area = ring.get_child()!
  const sync = () => {
    for (const w of [area, val])
      if (source.get() >= hot) w.add_css_class("hot")
      else w.remove_css_class("hot")
  }
  onCleanup(source.subscribe(sync))
  sync()
  return small ? ring : box("", true, 6, [ring, caption], { halign: Gtk.Align.CENTER })
}

export default function System(p: WidgetProps) {
  const small = p.size === "s"
  const gauges = [
    Gauge(small, "CPU", whileLive(cpu, p.live), pct, 0.85),
    Gauge(small, small ? "RAM" : "Memory", whileLive(ram, p.live), pct, 0.9),
    Gauge(small, "Disk", whileLive(disk, p.live), pct, 0.9),
    Gauge(small, "Temp", whileLive(temp, p.live), deg, 0.85),
  ]

  if (small) {
    const g = new Gtk.Grid({ columnHomogeneous: true, rowHomogeneous: true, hexpand: true, vexpand: true })
    gauges.forEach((w, i) => g.attach(w, i % 2, Math.floor(i / 2), 1, 1))
    return g
  }
  const row = box("dw-body", false, 0, gauges, { homogeneous: true, vexpand: true, valign: Gtk.Align.CENTER })
  return box("", true, 0, [...head("System").parts, row], { hexpand: true, vexpand: true })
}
