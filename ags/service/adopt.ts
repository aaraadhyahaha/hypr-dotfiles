import GLib from "gi://GLib"
import Gio from "gi://Gio"
import { execAsync } from "ags/process"
import { readText, saveText } from "./stateFile"
import { floatData, namedClasses, type DesktopEntry } from "./adoptModel.ts"

// Newly installed apps fit in by themselves: pane-icons' adopt.py makes their icon tile, and
// the window rules data (hypr/conf/apps.lua) learns which of them float.

const SCRIPT = `${GLib.get_home_dir()}/Projects/pane-icons/adopt.py`
const DATA = `${GLib.get_user_state_dir()}/ags/apps.lua-data`
const RULES = ["rules.lua", "shell.lua"].map((f) => `${GLib.get_user_config_dir()}/hypr/conf/${f}`)
const SETTLE_MS = 2000 // an install writes several desktop files

let running = false
let again = false
let pending = 0
let logged = false

function writeRules() {
  const entries = Gio.AppInfo.get_all().flatMap((a): DesktopEntry[] => {
    if (!a.should_show()) return []
    const info = a as unknown as {
      get_startup_wm_class?(): string | null
      get_categories?(): string | null
      get_boolean?(key: string): boolean
    }
    return [
      {
        id: a.get_id() ?? "",
        wmClass: info.get_startup_wm_class?.(),
        categories: info.get_categories?.(),
        terminal: info.get_boolean?.("Terminal"),
      },
    ]
  })
  const data = floatData(entries, namedClasses(RULES.map((f) => readText(f) ?? "").join("\n")))
  if (data !== readText(DATA)) saveText(DATA, data, "adopt")
}

async function adopt() {
  if (running) {
    again = true
    return
  }
  running = true
  do {
    again = false
    try {
      // one JSON line per newly adopted icon; nothing here needs them
      if (GLib.file_test(SCRIPT, GLib.FileTest.EXISTS)) await execAsync(["python3", SCRIPT])
    } catch (e) {
      if (!logged) console.error("adopt: adopt.py failed", e)
      logged = true
    }
    try {
      writeRules()
    } catch (e) {
      console.error("adopt: window rules", e)
    }
  } while (again)
  running = false
}

// the monitor lives as long as the shell, so it's kept here from GC
let monitor: Gio.AppInfoMonitor | null = null

/** adopts once the shell is idle, then after every change to the installed apps */
export function startAdopt() {
  monitor = Gio.AppInfoMonitor.get()
  monitor.connect("changed", () => {
    if (pending) GLib.source_remove(pending)
    pending = GLib.timeout_add(GLib.PRIORITY_LOW, SETTLE_MS, () => {
      pending = 0
      adopt()
      return GLib.SOURCE_REMOVE
    })
  })
  // low priority: after the first frame is drawn
  GLib.idle_add(GLib.PRIORITY_LOW, () => {
    adopt()
    return GLib.SOURCE_REMOVE
  })
}
