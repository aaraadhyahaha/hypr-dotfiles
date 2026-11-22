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
import Caffeine from "./modules/Caffeine"
import Power from "./modules/Power"
import Privacy from "./modules/Privacy"
import Recording from "./modules/Recording"
import SysMini from "./modules/SysMini"
import ScreenshotBtn from "./modules/ScreenshotBtn"
import QuickSettings from "./quicksettings/QuickSettings"
import { editing } from "../desktop/state"
import Icon from "../common/Icon"
import { BarGlass, glassAvailable, glasses } from "./glass/glass"

export default function Bar(gdkmonitor: Gdk.Monitor) {
  const { TOP, LEFT, RIGHT } = Astal.WindowAnchor
  const glass = new BarGlass(gdkmonitor.get_connector() ?? "")
  glasses.push(glass)
  const material = glassAvailable() ? "glass" : "material"

  // each pill is a capsule the glass draws from its bounds; content stays on top
  const pill = (name: string) => (self: Gtk.Widget) => glass.track(name, self)
  const media = Media() as Gtk.Widget
  media.add_css_class("glass-pill")
  media.valign = Gtk.Align.CENTER
  glass.track("media", media)

  return (
    <window
      visible
      name="bar"
      namespace="bar"
      class={editing.as((on) => ["Bar", material, on && "editing"].filter(Boolean).join(" "))}
      gdkmonitor={gdkmonitor}
      exclusivity={Astal.Exclusivity.EXCLUSIVE}
      anchor={TOP | LEFT | RIGHT}
      application={app}
      $={(self) => glass.attach(self as Gtk.Window)}
    >
      <overlay>
        {glass.area ?? <box class="glass-base" />}
        <box $type="overlay" class="scrim" canTarget={false} />
        <centerbox $type="overlay" class="body">
          <box $type="start" class="glass-pill" valign={Gtk.Align.CENTER} spacing={2} $={pill("start")}>
            <button class="edge" onClicked={() => toggleLauncher()}>
              <Icon name="apps" fill class="lg" />
            </button>
            <Sep />
            <Workspaces />
            <WindowTitle />
          </box>
          <box $type="center" spacing={8}>
            <box class="glass-pill" valign={Gtk.Align.CENTER} $={pill("clock")}>
              <DateMenu />
            </box>
            {media}
          </box>
          <box $type="end" class="glass-pill end" valign={Gtk.Align.CENTER} spacing={2} $={pill("status")}>
            <Privacy />
            <Recording />
            <SysMini />
            <ScreenshotBtn />
            <Battery />
            <Sep />
            <PomodoroPill />
            <QuickSettings />
            <Sep />
            <Tray />
            <Caffeine />
            <Power />
          </box>
        </centerbox>
      </overlay>
    </window>
  )
}
