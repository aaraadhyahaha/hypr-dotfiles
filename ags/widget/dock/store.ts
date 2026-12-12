import GLib from "gi://GLib"
import Gio from "gi://Gio"
import GioUnix from "gi://GioUnix"
import { createState } from "ags"
import { normalize, parseConfig, serializeConfig, type DockConfig } from "./configModel.ts"
import { frecencyScore, type Frecency } from "../launcher/model.ts"

// The dock's settings, saved to ~/.local/state/ags/dock.json (debounced, atomic).

const DIR = `${GLib.get_user_state_dir()}/ags`
const FILE = `${DIR}/dock.json`
const SAVE_MS = 300
const FRECENCY_FILE = `${GLib.get_home_dir()}/.cache/ags-launcher.json`

const installed = (id: string) => GioUnix.DesktopAppInfo.new(`${id}.desktop`) !== null

// Nautilus plus the launcher's most used installed apps; the launcher keys look like app:<id>.desktop
function firstRunPins(): string[] {
  const files = "org.gnome.Nautilus"
  let top: string[] = []
  try {
    const [ok, bytes] = GLib.file_get_contents(FRECENCY_FILE)
    if (ok) {
      const store = JSON.parse(new TextDecoder().decode(bytes)) as Frecency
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
    // no frecency file: fall through to the fallback
  }
  if (top.length) return [files, ...top]
  return [files, "kitty"].filter(installed)
}

let saved = false // a first-run file is written right away

function load(): DockConfig {
  let text: string | null = null
  try {
    const [ok, bytes] = GLib.file_get_contents(FILE)
    if (ok) text = new TextDecoder().decode(bytes)
  } catch {
    text = null // first run
  }
  if (text === null) {
    const c = normalize({ pinned: firstRunPins() })
    saved = false
    return c
  }
  const { config, ok } = parseConfig(text)
  saved = true
  if (!ok) {
    console.error(`dock: ${FILE} is unreadable; saved as dock.json.bak, using defaults`)
    try {
      Gio.File.new_for_path(FILE).move(Gio.File.new_for_path(`${FILE}.bak`), Gio.FileCopyFlags.OVERWRITE, null, null)
    } catch (e) {
      console.error("dock: backup failed", e)
    }
  }
  return config
}

const [config, setConfig] = createState<DockConfig>(load())
export { config }
let pending = 0

function write() {
  try {
    GLib.mkdir_with_parents(DIR, 0o755)
    GLib.file_set_contents(FILE, new TextEncoder().encode(serializeConfig(config.get())))
  } catch (e) {
    console.error("dock: save failed", e)
  }
}

function save() {
  if (pending) GLib.source_remove(pending)
  pending = GLib.timeout_add(GLib.PRIORITY_LOW, SAVE_MS, () => {
    pending = 0
    write()
    return GLib.SOURCE_REMOVE
  })
}

export function update(patch: Partial<DockConfig>) {
  setConfig(normalize({ ...config.get(), ...patch }))
  save()
}

if (!saved) write()
