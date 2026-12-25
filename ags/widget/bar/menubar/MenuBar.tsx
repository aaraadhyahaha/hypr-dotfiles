import { Astal, Gdk, Gtk } from "ags/gtk4"
import app from "ags/gtk4/app"
import { createComputed, createRoot } from "ags"
import { onDesk } from "../../../service/desk"
import { focusMode } from "../../../service/focusMode"
import { editing } from "../../desktop/state"
import { reportBar } from "../barReady"
import { watchCorner } from "../menu/cornerOpen"
import { createMenuHost } from "../menu/engine"
import type { MenuHost, Title } from "../menu/types"
import { leftTitles } from "../menus/index"
import { rightTitles } from "../status/index"
import Pips from "./Pips"
import { MENUBAR } from "./config"
import { createShade } from "./shade"
import { StripLayout } from "./StripLayout"

// The menu bar strip (bar.menubar): titles on the left, workspace pips and status titles on the right.
// What a title shows and opens comes from menus/ and status/; opening is the engine's (menu/engine.ts).

type Entry = { title: Title; widget: Gtk.Widget; dispose: () => void }

export type LiveBar = {
  connector: string | null
  host: MenuHost
  /** the titles on screen, left to right */
  titles: () => { id: string; x: number; width: number }[]
  shade: () => number
}
/** one per monitor, for request.ts */
export const bars: LiveBar[] = []

// the title's full-height box: pointer and keys are the engine's, only scroll and middle-click are here
function makeEntry(title: Title, host: MenuHost): Entry {
  return createRoot((dispose) => {
    const cls = ["mb-title", title.look].filter(Boolean).join(" ")
    const { tooltip, onScroll, onMiddle } = title
    const widget = (
      <box
        class={host.openId.as((id) => (id === title.id ? `${cls} open` : cls))}
        visible={title.visible ?? true}
        // no tooltip over an open menu
        tooltipText={tooltip ? createComputed(() => (host.openId() === null ? tooltip() : "")) : ""}
      >
        {onScroll && (
          <Gtk.EventControllerScroll
            flags={Gtk.EventControllerScrollFlags.VERTICAL}
            onScroll={(_, _dx, dy) => {
              if (dy !== 0) onScroll(dy)
            }}
          />
        )}
        {onMiddle && <Gtk.GestureClick button={Gdk.BUTTON_MIDDLE} onReleased={() => onMiddle()} />}
        <box class="lift" hexpand>{title.content()}</box>
      </box>
    ) as Gtk.Widget
    return { title, widget, dispose }
  })
}

// Desktop edit mode's scrim behind the bar: the desktop starts below the bar's zone. A window of its own,
// because blur on the bar's would leave a haze round every word. The bar lies over it (conf/shell.lua).
function createScrim(monitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor
  const win = new Astal.Window({
    application: app,
    name: "menubar-scrim",
    namespace: "menubar-scrim",
    cssClasses: ["MenuBarScrim"],
    gdkmonitor: monitor,
    layer: Astal.Layer.TOP,
    exclusivity: Astal.Exclusivity.IGNORE,
    anchor: TOP | LEFT | RIGHT,
    child: new Gtk.Box({ heightRequest: MENUBAR.height }),
    visible: false,
  })
  const sync = () => {
    win.layer = onDesk.get() ? Astal.Layer.BOTTOM : Astal.Layer.TOP // the bar's own layer
    win.visible = editing.get()
  }
  editing.subscribe(sync)
  onDesk.subscribe(sync)
  sync()
}

export default function MenuBar(monitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor
  // mapped before the bar: on the Desk both are on the bottom layer, and the later one is on top
  const shade = createShade(monitor)
  createScrim(monitor)
  const host = createMenuHost(monitor)
  watchCorner(host)
  const left = leftTitles(host)
  const right = rightTitles(host)
  const layout = new StripLayout()
  const strip = (<box class="strip" $={(self) => (self as Gtk.Widget).set_layout_manager(layout)} />) as Gtk.Box
  const pips = (<Pips />) as Gtk.Widget
  strip.append(pips)

  let entries: Entry[] = []
  // a title keeps its widget for as long as the same object is on the bar
  const sync = () => {
    const old = new Map(entries.map((e) => [e.title, e]))
    const take = (title: Title) => {
      const kept = old.get(title)
      if (kept) {
        old.delete(title)
        return kept
      }
      const made = makeEntry(title, host)
      strip.append(made.widget)
      return made
    }
    const l = left.get().map(take), r = right.get().map(take)
    entries = [...l, ...r]
    layout.parts = {
      left: l.map(({ title, widget }) => ({ widget, keep: title.look !== undefined })),
      right: [pips, ...r.map((e) => e.widget)],
    }
    // the engine lets go of the old widgets before they leave the bar
    host.setTitles(entries.map(({ title, widget }) => ({ title, widget })))
    for (const gone of old.values()) {
      strip.remove(gone.widget)
      gone.dispose()
    }
    strip.queue_resize()
  }

  const win = (
    <window
      visible={false}
      name="bar"
      namespace="menubar"
      class="MenuBar"
      gdkmonitor={monitor}
      // on the Desk the bar drops below the windows but keeps its zone, so nothing re-tiles
      layer={onDesk.as((on) => (on ? Astal.Layer.BOTTOM : Astal.Layer.TOP))}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
    >
      {strip}
    </window>
  ) as Gtk.Window

  sync()
  left.subscribe(sync)
  right.subscribe(sync)
  host.attach(win)
  reportBar(win)
  // focus mode unmaps the bar: its exclusive zone goes too, and the windows take the space
  win.visible = !focusMode.get()
  focusMode.subscribe(() => (win.visible = !focusMode.get()))

  bars.push({
    connector: monitor.get_connector(),
    host,
    shade,
    titles: () =>
      entries.flatMap(({ title, widget }) => {
        const [ok, b] = widget.compute_bounds(strip)
        return ok && widget.get_mapped() ? [{ id: title.id, x: b.get_x(), width: b.get_width() }] : []
      }),
  })
}
