import GLib from "gi://GLib"
import GioUnix from "gi://GioUnix"
import { createState } from "ags"
import { backUp, debounced, readText, saveText } from "../../service/stateFile"
import { normalize, parseConfig, serializeConfig, type DockConfig } from "./configModel.ts"
import { frecencyScore, type Frecency } from "../launcher/model.ts"

// The dock's settings, saved to ~/.local/state/ags/dock.json (debounced, atomic).

const FILE = `${GLib.get_user_state_dir()}/ags/dock.json`
const FRECENCY_FILE = `${GLib.get_home_dir()}/.cache/ags-launcher.json`

const installed = (id: string) => GioUnix.DesktopAppInfo.new(`${id}.desktop`) !== null

// Files (Yazi) plus the launcher's most used installed apps; the launcher keys look like app:<id>.desktop
function firstRunPins(): string[] {
  const files = "yazi-files"
  let top: string[] = []
  try {
    const text = readText(FRECENCY_FILE)
    if (text !== null) {
      const store = JSON.parse(text) as Frecency
      const now = Date.now()
      top = Object.entries(store)
        .filter(([k]) => k.startsWith("app:") && k.endsWith(".desktop"))
        .map(([k, v]) => ({ id: k.slice(4, -8), s: frecencyScore(v, now) }))
        .filter((e) => e.id !== files && e.s > 0 && installed(e.id))
        .sort((a, b) => b.s - a.s)
        .slice(0, 5)
        .map((e) => e.id)
    }
  } catch {
    // unreadable frecency file: fall through to the fallback
  }
  if (top.length) return [files, ...top]
  return [files, "kitty"].filter(installed)
}

let saved = false // a first-run file is written right away

function load(): DockConfig {
  const text = readText(FILE) // null: first run
  if (text === null) {
    const c = normalize({ pinned: firstRunPins() })
    saved = false
    return c
  }
  const { config, ok } = parseConfig(text)
  saved = true
  if (!ok) {
    console.error(`dock: ${FILE} is unreadable; saved as dock.json.bak, using defaults`)
    backUp(FILE, "dock")
  }
  return config
}

const [config, setConfig] = createState<DockConfig>(load())
export { config }

const write = () => saveText(FILE, serializeConfig(config.get()), "dock")
const save = debounced(write)

export function update(patch: Partial<DockConfig>) {
  setConfig(normalize({ ...config.get(), ...patch }))
  save()
}

if (!saved) write()
