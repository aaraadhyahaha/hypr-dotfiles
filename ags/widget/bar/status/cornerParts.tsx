import { type Accessor, createBinding, createComputed } from "ags"
import { Gtk } from "ags/gtk4"
import AstalNotifd from "gi://AstalNotifd?version=0.1"
import Gsk from "gi://Gsk"
import { elapsed, fmtElapsed } from "../../../service/recorder"
import { prefs } from "../../../service/prefs"
import { cpu, ramGb } from "../../../service/system"
import Icon from "../../common/Icon"
import { canvas, ink as solid } from "../../desktop/widgets/draw"
import Clock from "../modules/Clock"
import { privacyIcons } from "../modules/Privacy"

// What the corner's titles show on the bar (status/corner.ts). The strip puts 6px between a title's children.

const dnd = createBinding(AstalNotifd.get_default(), "dontDisturb")

// two switches (the approved prototype's drawing); Pane Symbols has no Control Center glyph
const CC_PATH =
  "M5 1.5h7a3.25 3.25 0 0 1 0 6.5H5a3.25 3.25 0 0 1 0-6.5Zm7 1.2a2.05 2.05 0 1 0 0 4.1 2.05 2.05 0 0 0 0-4.1Z" +
  "M5 9h7a3.25 3.25 0 0 1 0 6.5H5A3.25 3.25 0 0 1 5 9Zm0 1.2a2.05 2.05 0 1 0 0 4.1 2.05 2.05 0 0 0 0-4.1Z"
const CC_SIZE = 17

export const controlCenterIcon = (): Gtk.Widget => {
  const path = Gsk.Path.parse(CC_PATH)
  return canvas("", (s, _w, _h, ink) => path && s.append_fill(path, Gsk.FillRule.EVEN_ODD, solid(ink)), {
    contentWidth: CC_SIZE,
    contentHeight: CC_SIZE,
    hexpand: false,
    vexpand: false,
    valign: Gtk.Align.CENTER,
  })
}

export const clock = () => (
  <box class="mb-num">
    {/* before the date: the clock is fixed at the screen's edge, so its digits stay where they are */}
    <box visible={dnd} tooltipText="Do Not Disturb">
      <Icon name="nightlight" fill />
    </box>
    <Clock showDate={prefs.as((p) => p.barDate)} />
  </box>
) as Gtk.Widget

export const privacy = () => <box>{privacyIcons()}</box> as Gtk.Widget

export const recording = () => (
  <box>
    <box class="mb-dot" />
    <label class="mb-num" label={elapsed.as(fmtElapsed)} />
  </box>
) as Gtk.Widget

export const iconAnd = (icon: string, text: Accessor<string>) => (
  <box>
    <Icon name={icon} />
    <label class="mb-num" label={text} />
  </box>
) as Gtk.Widget

export const glyph = (icon: string) => <Icon name={icon} /> as Gtk.Widget

// a reading in its own room, polled only while it is on the bar
const reading = (icon: string, chars: number, text: Accessor<string>) => (
  <box>
    <Icon name={icon} />
    <label class="mb-num" xalign={1} widthChars={chars} label={text} />
  </box>
) as Gtk.Widget
export const cpuReading = () =>
  reading("memory", 4, createComputed(() => (prefs().barCpu ? `${Math.round(cpu() * 100)}%` : "")))
export const memoryReading = () => reading("memory_alt", 5, createComputed(() => (prefs().barMemory ? ramGb() : "")))
