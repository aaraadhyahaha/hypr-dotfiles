import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { reduceMotion, toggleReduceMotion } from "../../../service/animations"
import { readFileOr, setTheme, themeMode, WALL_FILE } from "../../bar/quicksettings/theme"
import { toggleWallpapers } from "../../wallpapers/Wallpapers"
import type { Page } from "../types"

// "" while none is set (path_get_basename would give ".")
const wallName = () => {
  const path = readFileOr(WALL_FILE, "")
  return path && GLib.path_get_basename(path).replace(/\.[^.]*$/, "")
}
const [wallpaper, setWallpaper] = createState("")
const [hasGtkSettings] = createState(GLib.find_program_in_path("nwg-look") !== null)

export const appearance: Page = {
  id: "appearance",
  title: "Appearance",
  icon: "contrast",
  refresh: () => setWallpaper(wallName()),
  groups: [
    [
      {
        kind: "switch",
        label: "Dark mode",
        value: themeMode.as((m) => m === "dark"),
        set: (on) => setTheme(on ? "dark" : "light"),
      },
      {
        kind: "switch",
        label: "Turn off animations",
        value: reduceMotion,
        set: (on) => {
          if (on !== reduceMotion.get()) toggleReduceMotion()
        },
      },
    ],
    [
      { kind: "go", label: "Wallpaper", value: wallpaper, onClick: () => toggleWallpapers() },
      {
        kind: "go",
        label: "GTK settings",
        visible: hasGtkSettings,
        onClick: () => execAsync(["sh", "-c", "setsid nwg-look >/dev/null 2>&1 &"]).catch(console.error),
      },
    ],
  ],
}
