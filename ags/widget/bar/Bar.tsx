import app from "ags/gtk4/app"
import { Astal, Gdk, Gtk } from "ags/gtk4"
import { toggleLauncher } from "../launcher/Launcher"
import PomodoroPill from "../pomodoropill/PomodoroPill"
import Sep from "./common/Sep"
import Workspaces from "./modules/Workspaces"
import WindowTitle from "./modules/WindowTitle"
import DateMenu from "./modules/DateMenu"
import Media from "../media/Media"
import Tray from "./modules/Tray"
import Battery from "./modules/Battery"
import Privacy from "./modules/Privacy"
import Recording from "./modules/Recording"
import SysMini from "./modules/SysMini"
import QuickSettings from "./quicksettings/QuickSettings"
import { editing } from "../desktop/state"
import { onDesk } from "../../service/desk"
import { focusMode } from "../../service/focusMode"
import Icon from "../common/Icon"
import { BarLayout } from "./BarLayout"
import { reportBar } from "./barReady"
import { MENUBAR } from "./menubar/config"
import MenuBar from "./menubar/MenuBar"
import { GLASS } from "./glass/config"
import { BarGlass, glassAvailable, glasses } from "./glass/glass"

// the bar's items, shared by both layouts (bar.shell). The right side is what comes and goes, then
// readings, then the Control Center in the corner: controls live in there, not on the bar
const startItems = () => [
  <button class="edge" onClicked={() => toggleLauncher()}>
    <Icon name="apps" fill class="lg" />
  </button>,
  <Sep />,
  <Workspaces />,
  <WindowTitle />,
]
const endItems = () => [
  <Privacy />,
  <Recording />,
  <Tray />,
  <SysMini />,
  <PomodoroPill />,
  <Battery />,
  <Sep />,
  <QuickSettings />,
]

// on the Desk the bar drops below the windows instead of hiding: it keeps its exclusive zone, so
// no other workspace re-tiles when you come and go
const barLayer = () => onDesk.as((on) => (on ? Astal.Layer.BOTTOM : Astal.Layer.TOP))

// focus mode unmaps the bar: its exclusive zone goes too, and the windows take the space
const barVisible = () => focusMode.as((on) => !on)

// a panel left open would outlive the bar it hangs from
function closePopovers(w: Gtk.Widget) {
  if (w instanceof Gtk.Popover) return w.popdown()
  for (let c = w.get_first_child(); c; c = c.get_next_sibling()) closePopovers(c)
}
const closeOnFocus = (win: Gtk.Window) => focusMode.subscribe(() => focusMode.get() && closePopovers(win))

export default function Bar(gdkmonitor: Gdk.Monitor) {
  if (MENUBAR.enabled) return MenuBar(gdkmonitor)
  return GLASS.enabled ? GlassBar(gdkmonitor) : ClassicBar(gdkmonitor)
}

// GLASS.enabled off: one 48px body under Hyprland's layer blur, nothing from bar.glass
function ClassicBar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor

  return (
    <window
      visible={barVisible()}
      name="bar"
      namespace="bar-material"
      class={editing.as((on) => (on ? "Bar editing" : "Bar"))}
      $={(self) => {
        closeOnFocus(self as Gtk.Window)
        reportBar(self as Gtk.Window)
      }}
      gdkmonitor={gdkmonitor}
      layer={barLayer()}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
    >
      <centerbox class="body">
        <box $type="start" spacing={2}>
          {startItems()}
        </box>
        <box $type="center" spacing={4}>
          <DateMenu />
          <Media />
        </box>
        <box $type="end" class="end" spacing={2}>
          {endItems()}
        </box>
      </centerbox>
    </window>
  )
}

// GLASS.enabled on: a transparent 50px strip of Liquid Glass pills (bar.glass)
function GlassBar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor
  const glass = new BarGlass(gdkmonitor.get_connector() ?? "")
  glasses.push(glass)
  // live glass takes no layer blur (hypr conf/shell.lua): it would darken the glass's half-covered edge
  // pixels into an outline at fractional scales. Only `bar-material` is blurred
  const material = glassAvailable() ? "glass" : "material"

  // each pill is a capsule the glass draws from its bounds; content stays on top
  const pill = (name: string) => (self: Gtk.Widget) => glass.track(name, self)
  const media = Media() as Gtk.Widget
  media.add_css_class("glass-pill")
  media.valign = Gtk.Align.CENTER
  // beside the clock but outside the centre slot: the clock stays put when media appears,
  // and the window title gives up the room
  media.halign = Gtk.Align.END
  media.hexpand = true
  glass.track("media", media)

  return (
    <window
      visible={barVisible()}
      name="bar"
      namespace={material === "glass" ? "bar" : "bar-material"}
      class={editing.as((on) => ["Bar", "liquid", material, on && "editing"].filter(Boolean).join(" "))}
      gdkmonitor={gdkmonitor}
      layer={barLayer()}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
      $={(self) => {
        glass.attach(self as Gtk.Window)
        closeOnFocus(self as Gtk.Window)
        reportBar(self as Gtk.Window)
      }}
    >
      <overlay>
        {glass.area ?? <box class="glass-base" />}
        {glass.area && <box $type="overlay" halign={Gtk.Align.START} valign={Gtk.Align.START} $={(self) => (self as Gtk.Box).append(glass.probe)} />}
        <box $type="overlay" class="scrim" canTarget={false} />
        <box $type="overlay" class="body" $={(self) => (self as Gtk.Widget).set_layout_manager(new BarLayout())}>
          {/* BarLayout: three slots, the clock exactly centred. No spacing or margin: neighbours
              that touch fuse in the glass (a gap past GLASS.shader.merge would keep them apart) */}
          <box>
            <box class="glass-pill" halign={Gtk.Align.START} valign={Gtk.Align.CENTER} spacing={2} $={pill("start")}>
              {startItems()}
            </box>
            {media}
          </box>
          <box class="glass-pill" valign={Gtk.Align.CENTER} $={pill("clock")}>
            <DateMenu />
          </box>
          <box class="glass-pill end" halign={Gtk.Align.END} valign={Gtk.Align.CENTER} spacing={2} $={pill("status")}>
            {endItems()}
          </box>
        </box>
      </overlay>
    </window>
  )
}
