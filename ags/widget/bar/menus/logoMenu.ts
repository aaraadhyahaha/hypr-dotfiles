import { Gtk } from "ags/gtk4"
import { runPower } from "../../../service/power"
import { items, killApp } from "../../dock/service.ts"
import { openPath } from "../../files/fileList.ts"
import { toggleLauncher } from "../../launcher/Launcher"
import { listRecent } from "../../launcher/preview"
import { kindOf } from "../../launcher/filesModel"
import { openSettings } from "../../settings/open"
import { toggleWallpapers } from "../../wallpapers/Wallpapers"
import type { Menu, Row } from "../menu/types"
import { togglePage } from "../quicksettings/cc"
import { clip } from "./appMenuModel.ts"

const RECENT = 10

const recentRows = (): Row[] => {
  const files = listRecent(RECENT).map(({ path }): Row => ({
    kind: "item", id: path, text: clip(path.slice(path.lastIndexOf("/") + 1)),
    icon: kindOf(path, false) === "Image" ? "image" : "draft", act: () => openPath(path),
  }))
  const clear: Row = { kind: "item", icon: "delete", text: "Clear Menu", off: !files.length, act: () => Gtk.RecentManager.get_default().purge_items() }
  return files.length ? [...files, { kind: "sep" }, clear] : [clear]
}

const running = () => items.peek().flatMap((i) => (i.kind === "app" && i.app.windows.length ? [i.app] : []))
const killRows = (): Row[] => running().map((a) => ({ kind: "item", id: a.key, text: clip(a.name), act: () => killApp(a.key) }))

// these end the session or close apps: the power page asks before it does
const askPower = () => togglePage("power")

const rows = (): Row[] => [
  { kind: "item", icon: "info", text: "About This Computer", off: true }, // no window for it yet
  { kind: "sep" },
  { kind: "item", icon: "settings", text: "Settings…", key: "W ,", act: () => openSettings() },
  { kind: "item", icon: "apps", text: "Open Launcher", key: "W Space", act: () => toggleLauncher() },
  { kind: "item", icon: "wallpaper", text: "Change Wallpaper…", key: "W W", act: () => toggleWallpapers() },
  { kind: "sep" },
  { kind: "item", icon: "history", text: "Recent Files", sub: recentRows },
  { kind: "sep" },
  { kind: "item", icon: "cancel_presentation", text: "Force Quit…", off: !running().length, sub: killRows },
  { kind: "sep" },
  { kind: "item", icon: "bedtime", text: "Sleep", act: () => void runPower("suspend") },
  { kind: "item", icon: "restart_alt", text: "Restart…", act: askPower },
  { kind: "item", icon: "power_settings_new", text: "Shut Down…", act: askPower },
  { kind: "sep" },
  { kind: "item", icon: "lock", text: "Lock Screen", key: "W L", act: () => void runPower("lock") },
  { kind: "item", icon: "logout", text: "Log Out…", key: "W M", act: askPower },
]

export const logoMenu: Menu = { kind: "menu", rows, watch: (changed) => items.subscribe(changed) }
