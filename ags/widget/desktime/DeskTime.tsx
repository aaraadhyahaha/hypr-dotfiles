import app from "ags/gtk4/app"
import { Astal, Gtk } from "ags/gtk4"
import GLib from "gi://GLib"
import cairo from "cairo"
import { onDesk } from "../../service/desk"
import { focusMode } from "../../service/focusMode"
import { deskTime } from "../../service/deskTimeModel"
import { pomodoro } from "../../service/pomodoro"
import { readText } from "../../service/stateFile"

// The time left, small and dim in the Desk's bottom-left corner: Continuum or the bar's Pomodoro.

const CONTINUUM = `${GLib.get_user_runtime_dir()}/continuum/state.json`
const CHECK_S = 5

export default function DeskTime() {
  let win: Astal.Window
  let label: Gtk.Label
  let timer = 0

  const refresh = () => {
    const text = onDesk.get() && !focusMode.get() ? deskTime(readText(CONTINUUM), pomodoro.state, Date.now()) : ""
    if (text && text !== label.label) {
      label.label = text
      win.set_default_size(-1, -1) // a layer surface keeps its largest size
    }
    if (win.visible !== !!text) win.visible = !!text
  }

  // it only looks at the clock while the Desk is on screen
  const follow = () => {
    if (timer) GLib.source_remove(timer)
    timer = onDesk.get()
      ? GLib.timeout_add_seconds(GLib.PRIORITY_LOW, CHECK_S, () => (refresh(), GLib.SOURCE_CONTINUE))
      : 0
    refresh()
  }

  const { BOTTOM, LEFT } = Astal.WindowAnchor
  const window = (
    <window
      $={(self) => {
        win = self
        // clicks go through to the page under it
        self.connect("map", () => self.get_surface()?.set_input_region(new cairo.Region()))
      }}
      visible={false}
      name="desktime"
      namespace="desktime"
      class="DeskTime"
      layer={Astal.Layer.TOP}
      anchor={BOTTOM | LEFT}
      exclusivity={Astal.Exclusivity.IGNORE}
      application={app}
    >
      <label $={(self) => (label = self)} class="desktime" />
    </window>
  )
  onDesk.subscribe(follow)
  focusMode.subscribe(refresh)
  follow()
  return window
}
