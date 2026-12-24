import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import { timeout } from "ags/time"
import style from "./style.scss"
import Bar from "./widget/bar/Bar"
import Toasts from "./widget/toasts/Toasts"
import Launcher, { toggleLauncher, toggleLauncherMode } from "./widget/launcher/Launcher"
import { launcherBench } from "./widget/launcher/bench"
import Osd, { showBrightness } from "./widget/osd/Osd"
import DeskTime from "./widget/desktime/DeskTime"
import Wallpapers, { toggleWallpapers } from "./widget/wallpapers/Wallpapers"
import { ownFileManager } from "./widget/files/fileManager"
import { warmIndex } from "./widget/files/fileList.ts"
import Screenshot, { ShotPreview, screenshotRegion, screenshotFull } from "./widget/screenshot/Screenshot"
import ShotMenu, { toggleShotMenu } from "./widget/screenshot/ShotMenu"
import Overview, { toggleOverview } from "./widget/overview/Overview"
import { toggleDateMenu } from "./widget/bar/modules/DateMenu"
import { toggleCC, togglePage } from "./widget/bar/quicksettings/cc"
import Desktop, { toggleEditWidgets } from "./widget/desktop/Desktop"
import { focusMode, setFocusMode, toggleFocusMode } from "./service/focusMode"
import { LAYER_GONE } from "./widget/common/motion"
import { restoreTimers } from "./service/timer"
import { glasses } from "./widget/bar/glass/glass"
import { glassSurfaceRequest } from "./widget/common/GlassSurface"
import { barDebug } from "./widget/bar/barDebug"
import { menubarRequest } from "./widget/bar/menubar/request"
import { MENUBAR } from "./widget/bar/menubar/config"
import { togglePanel } from "./widget/bar/status/toggle"
import { dockRequest } from "./widget/dock/debug"
import Dock from "./widget/dock/Dock"
import { toggleSettings } from "./widget/settings/Settings"
import { openSettings } from "./widget/settings/open"
import { settingsBench } from "./widget/settings/bench"

// a panel hangs from the bar: leave focus mode first, and give the bar time to be on screen again
function withBar(open: () => void) {
  if (!focusMode.get()) return open()
  setFocusMode(false)
  timeout(LAYER_GONE, open)
}

app.start({
  css: style,
  requestHandler(argv, response) {
    if (argv[0] === "toggle-launcher") {
      toggleLauncher(argv[1])
      return response("ok")
    }
    if (argv[0] === "launcher-bench") {
      launcherBench(argv.slice(1)).then(response, (e) => response(`${e}\n${e.stack}`))
      return
    }
    if (argv[0] === "osd-brightness") {
      showBrightness()
      return response("ok")
    }
    if (argv[0] === "toggle-wallpapers") {
      toggleWallpapers()
      return response("ok")
    }
    if (argv[0] === "toggle-files") {
      toggleLauncherMode("files")
      return response("ok")
    }
    if (argv[0] === "screenshot") { screenshotRegion(); return response("ok") }
    if (argv[0] === "screenshot-full") { screenshotFull(); return response("ok") }
    if (argv[0] === "toggle-shotmenu") { toggleShotMenu(); return response("ok") }
    if (argv[0] === "toggle-clipboard") { toggleLauncherMode("clips"); return response("ok") }
    if (argv[0] === "toggle-overview") { toggleOverview(); return response("ok") }
    if (argv[0] === "toggle-datemenu") { withBar(MENUBAR.enabled ? () => togglePanel("clock") : toggleDateMenu); return response("ok") }
    if (argv[0] === "toggle-cc") { withBar(MENUBAR.enabled ? () => togglePanel("cc") : toggleCC); return response("ok") }
    if (argv[0] === "toggle-power") { withBar(() => (MENUBAR.enabled ? togglePanel("cc", "power") : togglePage("power"))); return response("ok") }
    if (argv[0] === "toggle-widgets") { toggleEditWidgets(); return response("ok") }
    if (argv[0] === "toggle-focus") { toggleFocusMode(); return response("ok") }
    if (argv[0] === "toggle-settings") { argv[1] ? openSettings(argv[1]) : toggleSettings(); return response("ok") }
    if (argv[0] === "settings-bench") {
      settingsBench(argv[1] ? Number(argv[1]) : undefined).then(response, (e) => response(`${e}\n${e.stack}`))
      return
    }
    if (argv[0] === "menubar") return response(menubarRequest(argv.slice(1)))
    if (argv[0] === "bar-debug") return response(barDebug(argv.slice(1)))
    if (argv[0] === "dock") return response(dockRequest(argv.slice(1)))
    if (argv[0] === "glass-surface") return response(glassSurfaceRequest(argv.slice(1)))
    if (argv[0] === "glass")
      return response(glasses.length ? glasses.map((g) => g.request(argv.slice(1))).join("\n") : "glass disabled (GLASS.enabled in widget/bar/glass/config.ts)")
    response("unknown request")
  },
  main() {
    // apps inherit the shell's folder (`ags run` starts in ~/.config/ags): Files and terminals open in home
    GLib.chdir(GLib.get_home_dir())
    restoreTimers()
    ownFileManager()
    warmIndex()
    Desktop()
    app.get_monitors().map(Bar)
    Toasts()
    Launcher()
    Osd()
    DeskTime()
    Wallpapers()
    Screenshot()
    ShotPreview()
    ShotMenu()
    Overview()
    Dock()
  },
})
