import app from "ags/gtk4/app"
import GLib from "gi://GLib"
import { timeout } from "ags/time"
import style from "./style.scss"
import MenuBar from "./widget/bar/menubar/MenuBar"
import Toasts from "./widget/toasts/Toasts"
import Launcher, { toggleLauncher, toggleLauncherMode } from "./widget/launcher/Launcher"
import { launcherBench } from "./widget/launcher/bench"
import Osd, { showBrightness } from "./widget/osd/Osd"
import River from "./widget/river/River"
import DeskTime from "./widget/desktime/DeskTime"
import Wallpapers, { toggleWallpapers } from "./widget/wallpapers/Wallpapers"
import { ownFileManager } from "./widget/files/fileManager"
import { warmIndex } from "./widget/files/fileList.ts"
import Screenshot, { ShotPreview, screenshotRegion, screenshotFull } from "./widget/screenshot/Screenshot"
import ShotMenu, { toggleShotMenu } from "./widget/screenshot/ShotMenu"
import Desktop, { toggleEditWidgets } from "./widget/desktop/Desktop"
import { focusMode, setFocusMode, toggleFocusMode } from "./service/focusMode"
import { LAYER_GONE } from "./widget/common/motion"
import { restoreTimers } from "./service/timer"
import { startAdopt } from "./service/adopt"
import { watchBattery } from "./service/lowBattery"
import { glassSurfaceRequest } from "./widget/common/GlassSurface"
import { menubarRequest } from "./widget/bar/menubar/request"
import { togglePanel } from "./widget/bar/status/toggle"
import { dockRequest } from "./widget/dock/debug"
import Dock from "./widget/dock/Dock"
import { toggleSettings } from "./widget/settings/Settings"
import { openSettings } from "./widget/settings/open"
import { authDemo, startAuth } from "./widget/auth/prompt"
import { closingDemo } from "./widget/closing/closing"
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
    if (argv[0] === "toggle-datemenu") { withBar(() => togglePanel("clock")); return response("ok") }
    if (argv[0] === "toggle-cc") { withBar(() => togglePanel("cc")); return response("ok") }
    if (argv[0] === "toggle-power") { withBar(() => togglePanel("cc", "power")); return response("ok") }
    if (argv[0] === "toggle-widgets") { toggleEditWidgets(); return response("ok") }
    if (argv[0] === "toggle-focus") { toggleFocusMode(); return response("ok") }
    if (argv[0] === "toggle-settings") { argv[1] ? openSettings(argv[1]) : toggleSettings(); return response("ok") }
    if (argv[0] === "settings-bench") {
      settingsBench(argv[1] ? Number(argv[1]) : undefined).then(response, (e) => response(`${e}\n${e.stack}`))
      return
    }
    if (argv[0] === "closing") return response(closingDemo(argv[1]))
    if (argv[0] === "auth") return response(authDemo(argv.slice(1)))
    if (argv[0] === "menubar") return response(menubarRequest(argv.slice(1)))
    if (argv[0] === "dock") return response(dockRequest(argv.slice(1)))
    if (argv[0] === "glass-surface") return response(glassSurfaceRequest(argv.slice(1)))
    response("unknown request")
  },
  main() {
    // apps inherit the shell's folder (`ags run` starts in ~/.config/ags): Files and terminals open in home
    GLib.chdir(GLib.get_home_dir())
    restoreTimers()
    ownFileManager()
    warmIndex()
    Desktop()
    app.get_monitors().forEach(MenuBar)
    Toasts()
    Launcher()
    Osd()
    River()
    DeskTime()
    Wallpapers()
    Screenshot()
    ShotPreview()
    ShotMenu()
    Dock()
    startAuth()
    startAdopt()
    watchBattery()
  },
})
