import GLib from "gi://GLib"
import { createState } from "ags"
import { execAsync } from "ags/process"
import { readText } from "../../../service/stateFile"

export const MODE_FILE = `${GLib.get_home_dir()}/.cache/theme_mode`
export const IDX_FILE = `${GLib.get_home_dir()}/.cache/theme_idx`
export const WALL_FILE = `${GLib.get_home_dir()}/.cache/last_wall`

export const readFileOr = (path: string, fallback: string) => readText(path)?.trim() ?? fallback

export const [themeMode, setThemeMode] = createState(readFileOr(MODE_FILE, "dark"))
export const [themeIdx, setThemeIdx] = createState(Number(readFileOr(IDX_FILE, "0")) || 0)

// write the mode, then let theme-apply.sh regenerate colours for every app
export function setTheme(mode: "dark" | "light") {
  setThemeMode(mode)
  execAsync(["sh", "-c", `echo ${mode} > ${MODE_FILE} && ~/.config/hypr/scripts/theme-apply.sh`]).catch(console.error)
}
