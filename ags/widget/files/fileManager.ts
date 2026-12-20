import Gio from "gi://Gio"
import GLib from "gi://GLib"
import { execAsync } from "ags/process"
import { openPath, showInFolder } from "./fileList.ts"

// "Show in folder" from browsers and other apps is a call to this D-Bus name, which Nautilus owns by
// default. The shell takes it at startup; while the shell is down, D-Bus starts Nautilus as before.

const NAME = "org.freedesktop.FileManager1"
const PATH = "/org/freedesktop/FileManager1"
const method = (name: string) =>
  `<method name="${name}"><arg type="as" direction="in"/><arg type="s" direction="in"/></method>`
const XML = `<node><interface name="${NAME}">${["ShowFolders", "ShowItems", "ShowItemProperties"].map(method).join("")}</interface></node>`

const toPath = (uri: string) => Gio.File.new_for_uri(uri).get_path()

// Yazi has no path for a share that isn't mounted as files: Nautilus opens it
const fallback = (args: string[]) => execAsync(["nautilus", ...args]).catch(console.error)

// one window per folder, on the first of its items
function showItems(uris: string[]) {
  const seen = new Set<string>()
  for (const uri of uris) {
    const path = toPath(uri)
    if (!path) {
      fallback(["--select", uri])
      continue
    }
    const dir = GLib.path_get_dirname(path)
    if (seen.has(dir)) continue
    seen.add(dir)
    showInFolder(path)
  }
}

const impl = {
  ShowFolders(uris: string[], _startupId: string) {
    for (const uri of uris) {
      const path = toPath(uri)
      if (path) openPath(path)
      else fallback(["--new-window", uri])
    }
  },
  ShowItems: (uris: string[], _startupId: string) => showItems(uris),
  ShowItemProperties: (uris: string[], _startupId: string) => showItems(uris),
}

let exported: Gio.DBusExportedObject | null = null // kept: a collected object stops answering

export function ownFileManager() {
  if (exported) return
  exported = Gio.DBusExportedObject.wrapJSObject(XML, impl)
  exported.export(Gio.DBus.session, PATH)
  Gio.bus_own_name(Gio.BusType.SESSION, NAME, Gio.BusNameOwnerFlags.NONE, null, null, null)
}
