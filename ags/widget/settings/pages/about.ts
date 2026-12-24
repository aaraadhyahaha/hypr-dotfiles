import { createState } from "ags"
import GLib from "gi://GLib"
import Gio from "gi://Gio"
import AstalHyprland from "gi://AstalHyprland"
import { Gtk } from "ags/gtk4"
import { execAsync } from "ags/process"
import { read } from "../../../service/system"
import { MARK, NAME } from "../../common/mark"
import { cpuName, gpuNames, memTotal, modelName, osName, storage } from "../aboutModel"
import type { Page, Row } from "../types"

// The computer, only to read. What can't be read has no row.

const FACTS = ["Model", "Processor", "Graphics", "Memory", "Storage", "Name", "System", "Kernel", "Hyprland"] as const
type Fact = (typeof FACTS)[number]
const [facts, setFacts] = createState<Partial<Record<Fact, string>>>({})
let asked = false

const row = (label: Fact): Row => ({
  kind: "info",
  label,
  value: facts.as((f) => f[label] ?? ""),
  visible: facts.as((f) => !!f[label]),
})

// the system's partition, and the home's where that is another one
function disk() {
  let [used, free] = [0, 0]
  const seen = new Set<string | null>()
  for (const path of ["/", GLib.get_home_dir()]) {
    try {
      const at = Gio.File.new_for_path(path)
      const id = at.query_info("id::filesystem", Gio.FileQueryInfoFlags.NONE, null).get_attribute_string("id::filesystem")
      if (seen.has(id)) continue
      seen.add(id)
      const info = at.query_filesystem_info("filesystem::used,filesystem::free", null)
      used += info.get_attribute_uint64("filesystem::used")
      free += info.get_attribute_uint64("filesystem::free")
    } catch {}
  }
  return storage(used, free)
}

function hyprland() {
  try {
    return JSON.parse(AstalHyprland.get_default().message("j/version")).tag?.replace(/^v/, "") ?? ""
  } catch {
    return ""
  }
}

function refresh() {
  const storage = disk()
  if (asked) return setFacts((f) => ({ ...f, Storage: storage })) // the rest stays as it is until a restart
  asked = true
  const dmi = (name: string) => read(`/sys/class/dmi/id/${name}`).trim()
  setFacts({
    Model: modelName(dmi("sys_vendor"), dmi("product_name")),
    Processor: cpuName(read("/proc/cpuinfo")),
    Memory: memTotal(read("/proc/meminfo")),
    Storage: storage,
    Name: GLib.get_host_name(),
    System: osName(read("/etc/os-release")),
    Kernel: read("/proc/sys/kernel/osrelease").trim(),
    Hyprland: hyprland(),
  })
  if (GLib.find_program_in_path("lspci"))
    execAsync(["lspci", "-mm"]).then((o) => setFacts((f) => ({ ...f, Graphics: gpuNames(o) }))).catch(console.error)
}

function head() {
  const box = new Gtk.Box({ cssClasses: ["set-brand"], spacing: 16 })
  box.append(new Gtk.Label({ label: MARK, cssClasses: ["mark"] }))
  box.append(new Gtk.Label({ label: NAME, cssClasses: ["wordmark"] }))
  return box
}

export const about: Page = {
  id: "about",
  title: "About",
  icon: "computer",
  head,
  groups: [FACTS.slice(0, 5).map(row), FACTS.slice(5).map(row)],
  refresh,
}
